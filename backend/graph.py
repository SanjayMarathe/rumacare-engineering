import json
import re
from pathlib import Path
from typing import Optional

from langchain_anthropic import ChatAnthropic
from langchain_core.messages import HumanMessage
from langgraph.graph import StateGraph, START, END
from langgraph.types import StreamWriter

from models import (
    GeneralAuth,
    DrugAuth,
    PipelineState,
    PAYER_DIR_MAP,
    SOURCE_FILES,
)
from prompts import (
    GENERAL_AUTH_PROMPT,
    DRUG_AUTH_PROMPT,
    CONFLICT_ANALYZER_PROMPT,
    JUDGE_PROMPT,
)

PAYER_SOURCES_DIR = Path(__file__).parent.parent / "payer_sources"

# ── LLM instances ─────────────────────────────────────────────────────────────

llm = ChatAnthropic(model="claude-sonnet-4-6", temperature=0)
llm_structured_general = llm.with_structured_output(GeneralAuth)
llm_structured_drug = llm.with_structured_output(DrugAuth)


# ── Helper ────────────────────────────────────────────────────────────────────

def read_source_file(payer: str, source_file: str) -> str:
    payer_dir = PAYER_DIR_MAP.get(payer, payer.lower().replace(" ", "_"))
    file_path = PAYER_SOURCES_DIR / payer_dir / source_file
    if not file_path.exists():
        return f"[File not found: {file_path}]"
    return file_path.read_text(encoding="utf-8")


def parse_confidence(text: str, section: str) -> float:
    """Extract confidence score from judge output text."""
    pattern = rf"## {re.escape(section)}.*?Confidence:\s*([\d.]+)"
    match = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
    if match:
        try:
            return float(match.group(1))
        except ValueError:
            pass
    return 0.85


def parse_source_trusted(text: str, section: str) -> str:
    """Extract trusted source label from judge output text."""
    pattern = rf"## {re.escape(section)}.*?Source Trusted:\s*(.+)"
    match = re.search(pattern, text, re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip().split("\n")[0]
    return "Unknown"


# ── Source agent factory ──────────────────────────────────────────────────────

def make_source_agent(source_file: str, source_type: str):
    """Returns an async LangGraph node that extracts auth info from one source file."""

    async def node(state: PipelineState, writer: StreamWriter):
        payer = state["payer"]
        drug = state.get("drug") or "any covered specialty medication"
        content = read_source_file(payer, source_file)

        writer({"event": "agent_start", "agent": source_file})

        # ── LLM Call 1: General auth instructions ──────────────────────────
        writer({"event": "agent_llm1_start", "agent": source_file})
        general_auth: GeneralAuth = await llm_structured_general.ainvoke(
            [HumanMessage(content=GENERAL_AUTH_PROMPT.format(
                source_file=source_file,
                payer=payer,
                content=content,
            ))]
        )
        writer({
            "event": "agent_llm1_complete",
            "agent": source_file,
            "data": general_auth.model_dump(),
        })

        # ── LLM Call 2: Drug-specific step-by-step instructions ────────────
        writer({"event": "agent_llm2_start", "agent": source_file})
        drug_auth: DrugAuth = await llm_structured_drug.ainvoke(
            [HumanMessage(content=DRUG_AUTH_PROMPT.format(
                source_file=source_file,
                payer=payer,
                drug=drug,
                content=content,
            ))]
        )
        writer({
            "event": "agent_llm2_complete",
            "agent": source_file,
            "data": drug_auth.model_dump(),
        })

        writer({"event": "agent_complete", "agent": source_file})

        extraction = {
            "source_file": source_file,
            "source_type": source_type,
            "source_date": general_auth.source_date,
            "payer": payer,
            "general_auth": general_auth.model_dump(),
            "drug_auth": drug_auth.model_dump(),
        }

        return {"source_extractions": [extraction]}

    # LangGraph uses the function name as the node label — set it to the file name
    node.__name__ = source_file
    return node


# ── Conflict analyzer node ────────────────────────────────────────────────────

async def conflict_analyzer_node(state: PipelineState, writer: StreamWriter):
    payer = state["payer"]
    drug = state.get("drug") or "any covered specialty medication"
    extractions = state["source_extractions"]

    writer({"event": "conflict_start"})

    prompt = CONFLICT_ANALYZER_PROMPT.format(
        payer=payer,
        drug=drug,
        extractions_json=json.dumps(extractions, indent=2),
    )

    response = await llm.ainvoke([HumanMessage(content=prompt)])
    raw = response.content

    # Parse JSON from response (model may wrap it in ```json blocks)
    json_match = re.search(r"\{[\s\S]*\}", raw)
    if json_match:
        try:
            analysis = json.loads(json_match.group())
        except json.JSONDecodeError:
            analysis = {
                "conflicts": [],
                "alternative_pathways_general": [],
                "alternative_pathways_drug": [],
                "summary": raw,
            }
    else:
        analysis = {
            "conflicts": [],
            "alternative_pathways_general": [],
            "alternative_pathways_drug": [],
            "summary": raw,
        }

    writer({"event": "conflict_complete", "data": analysis})

    return {"conflict_analysis": analysis}


# ── Judge node ────────────────────────────────────────────────────────────────

async def judge_node(state: PipelineState, writer: StreamWriter):
    payer = state["payer"]
    drug = state.get("drug") or "any covered specialty medication"
    extractions = state["source_extractions"]
    conflict_analysis = state.get("conflict_analysis", {})

    writer({"event": "judge_start"})

    prompt = JUDGE_PROMPT.format(
        payer=payer,
        drug=drug,
        conflict_analysis_json=json.dumps(conflict_analysis, indent=2),
        extractions_json=json.dumps(extractions, indent=2),
    )

    # Stream tokens to frontend
    full_text = ""
    async for chunk in llm.astream([HumanMessage(content=prompt)]):
        if chunk.content:
            writer({"event": "judge_token", "data": {"token": chunk.content}})
            full_text += chunk.content

    # Build a lightweight structured verdict from the streamed text
    verdict = {
        "reasoning": full_text,
        "confidence_general": parse_confidence(full_text, "GENERAL AUTH — BEST ROUTE"),
        "confidence_drug": parse_confidence(full_text, f"DRUG-SPECIFIC AUTH — BEST ROUTE ({drug})"),
        "source_general": parse_source_trusted(full_text, "GENERAL AUTH — BEST ROUTE"),
        "source_drug": parse_source_trusted(full_text, f"DRUG-SPECIFIC AUTH — BEST ROUTE ({drug})"),
    }

    writer({"event": "judge_complete", "data": verdict})

    return {"final_judgment": verdict}


# ── Graph assembly ────────────────────────────────────────────────────────────

def build_graph():
    builder = StateGraph(PipelineState)

    # Add one node per source file
    for source_file, source_type in SOURCE_FILES:
        builder.add_node(source_file, make_source_agent(source_file, source_type))
        builder.add_edge(START, source_file)            # fan-out: all 4 start in parallel
        builder.add_edge(source_file, "conflict_analyzer")  # fan-in: all feed into analyzer

    builder.add_node("conflict_analyzer", conflict_analyzer_node)
    builder.add_node("judge", judge_node)
    builder.add_edge("conflict_analyzer", "judge")
    builder.add_edge("judge", END)

    return builder.compile()


graph = build_graph()

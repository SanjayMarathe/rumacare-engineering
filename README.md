# PA Reconciliation Pipeline

A multi-source prior authorization (PA) route finder that uses an **LLM-as-Judge agentic architecture** to reconcile conflicting instructions across four source documents and surface the single most credible submission pathway for any insurance payer.

---

## What It Does

Insurance providers publish PA submission instructions across multiple channels — provider manuals, phone transcripts, web pages, and denial letters — and they frequently contradict each other. This pipeline ingests all four sources in parallel, identifies every field-level conflict, and uses an LLM judge (ranked by source credibility) to select the authoritative route.

---

## LLM-as-Judge Architecture

The core design pattern is **LLM-as-Judge**: rather than asking a single model to reason over everything at once, multiple specialized agents produce independent candidate outputs, and a separate judge model evaluates them against an explicit credibility rubric.

```
┌─────────────────────────────────────────────────────────────────────┐
│                         STAGE 1 — Fan-Out                           │
│                                                                     │
│   ┌──────────────────┐  ┌──────────────────┐                        │
│   │  Provider Manual │  │ Phone Transcript │                        │
│   │     Agent        │  │     Agent        │  ← 4 agents run        │
│   └────────┬─────────┘  └────────┬─────────┘    in parallel via    │
│            │                     │               LangGraph fan-out  │
│   ┌────────┴─────────┐  ┌────────┴─────────┐                        │
│   │    Web Page      │  │  Denial Letter   │                        │
│   │     Agent        │  │     Agent        │                        │
│   └──────────────────┘  └──────────────────┘                        │
│                                                                     │
│   Each agent makes 2 LLM calls (structured output):                 │
│     LLM Call 1 → GeneralAuth  (submission method, fax, portal, ...) │
│     LLM Call 2 → DrugAuth     (steps, requirements, auth period)    │
└─────────────────────────┬───────────────────────────────────────────┘
                          │  8 structured extractions (fan-in)
┌─────────────────────────▼───────────────────────────────────────────┐
│                      STAGE 2 — Conflict Analysis                    │
│                                                                     │
│   Conflict Analyzer LLM receives all 4 extractions and:            │
│     • Identifies every field where sources disagree                 │
│     • Generates 2-3 alternative submission pathways                 │
│     • Writes a narrative summary of root causes                     │
└─────────────────────────┬───────────────────────────────────────────┘
                          │  conflict report + all extractions
┌─────────────────────────▼───────────────────────────────────────────┐
│                       STAGE 3 — LLM Judge                           │
│                                                                     │
│   The Judge applies a strict credibility rubric:                    │
│                                                                     │
│     Priority 1 ████  Denial Letters    — transaction ground-truth   │
│     Priority 2 ███   Phone Transcripts — live agent, most recent    │
│     Priority 3 ██    Web Pages         — published, may lag policy  │
│     Priority 4 █     Provider Manuals  — official but often outdated│
│                                                                     │
│   Judge outputs (streamed tokens):                                  │
│     • Best general auth route with contact info                     │
│     • Best drug auth route with step-by-step instructions           │
│     • Confidence score per decision (0.0 – 1.0)                     │
│     • Named trusted source per decision                             │
│     • Full reasoning narrative                                      │
└─────────────────────────────────────────────────────────────────────┘
```

### Why This Pattern?

| Naive Approach | LLM-as-Judge |
|---|---|
| One model reads all 4 docs and picks | Specialist agents extract, judge evaluates |
| No explicit credibility ranking | Rubric forces priority ordering |
| Conflicts are implicit or ignored | Conflicts surfaced explicitly before judgment |
| Single point of hallucination | Judge can cite *which source* it trusted |
| Hard to audit | Every decision traceable to a named source |

The key insight is that the judge does not re-read the source documents. It receives only the structured extractions and the conflict report — a deliberate separation between **information retrieval** (Stage 1) and **decision making** (Stage 3). This mirrors how a human expert would work: staff gather the data, the expert makes the call.

---

## Technical Stack

### Backend

| Component | Technology |
|---|---|
| API server | FastAPI with `StreamingResponse` (SSE) |
| Agentic pipeline | LangGraph `StateGraph` |
| LLM | `claude-sonnet-4-6` via `langchain-anthropic` |
| Structured output | Pydantic models + `with_structured_output()` |
| Concurrency | LangGraph parallel fan-out (asyncio) |

**Pipeline state** (TypedDict passed through the graph):
```python
class PipelineState(TypedDict):
    payer: str
    drug: str
    source_extractions: Annotated[List[dict], add]  # parallel reducer
    conflict_analysis: Optional[dict]
    final_judgment: Optional[dict]
```

The `Annotated[List[dict], add]` reducer is what makes fan-out work — all 4 source agents write to the same list concurrently without overwriting each other.

**Streaming**: The backend streams Server-Sent Events (SSE) for every meaningful pipeline event (`agent_start`, `agent_llm1_complete`, `agent_llm2_complete`, `conflict_complete`, `judge_start`, `judge_token`, `judge_complete`, `done`). The judge response is streamed token-by-token so the frontend can render it progressively.

### Frontend

| Component | Technology |
|---|---|
| Framework | React 19 + Vite |
| Routing | React Router v7 |
| State | `useReducer` with SSE-driven dispatch |
| Markdown rendering | `react-markdown` + `remark-gfm` |
| PDF export | `jspdf` (text-based, no canvas) |
| Caching | `localStorage` (24 h TTL, keyed by payer) |

**UI Architecture:**

```
/             Home page       — payer selection
/results      Pipeline page   — live agent collaboration feed + accordion stages
/judge        Verdict page    — structured judge output, PDF download
```

The Results page uses a 2-column layout: a left sidebar tracks pipeline stage progress (collapsible accordions), while the right panel shows a live **agent collaboration feed** — a chat-style stream where each agent posts messages as it extracts data, the conflict analyzer reports its findings, and the judge streams its reasoning in real time.

**Reducer pattern**: All SSE events are dispatched into a single `useReducer`, which simultaneously updates agent status, appends conversation messages, and accumulates the streamed judge text — keeping the entire page reactive off one state tree with no external store.

---

## Data Flow

```
Browser                    FastAPI                  LangGraph
  │                           │                         │
  │  POST /api/reconcile       │                         │
  │──────────────────────────▶│                         │
  │                           │  graph.astream()        │
  │                           │────────────────────────▶│
  │                           │                         │ START
  │                           │                         │   ├─▶ provider_manual agent ──┐
  │◀── SSE: agent_start ──────│◀── writer(event) ───────│   ├─▶ phone_transcript agent ─┤ parallel
  │◀── SSE: agent_llm1_complete│                         │   ├─▶ web_page agent ─────────┤
  │◀── SSE: agent_llm2_complete│                         │   └─▶ denial_letter agent ────┘
  │◀── SSE: agent_complete ───│                         │                               │
  │                           │                         │ conflict_analyzer ◀───────────┘
  │◀── SSE: conflict_complete │◀── writer(event) ───────│
  │                           │                         │ judge
  │◀── SSE: judge_start ──────│◀── writer(event) ───────│
  │◀── SSE: judge_token x N ──│◀── astream tokens ──────│ (streaming)
  │◀── SSE: judge_complete ───│◀── writer(event) ───────│
  │◀── SSE: done ─────────────│                         │ END
```

---

## Project Structure

```
rumacare_engineering/
├── backend/
│   ├── main.py          # FastAPI app, SSE streaming endpoint
│   ├── graph.py         # LangGraph pipeline (agents, conflict analyzer, judge)
│   ├── models.py        # Pydantic schemas + pipeline state type
│   ├── prompts.py       # All LLM prompts (general auth, drug auth, conflict, judge)
│   └── requirements.txt
│
├── frontend/
│   └── src/
│       ├── pages/
│       │   ├── Home.jsx        # Payer selection
│       │   ├── Results.jsx     # Live pipeline view + agent feed
│       │   └── JudgePage.jsx   # Structured verdict + PDF export
│       └── components/
│           ├── AgentConversation.jsx  # Real-time agent chat feed
│           ├── AgentCard.jsx          # Per-source extraction display
│           └── ConflictPanel.jsx      # Conflict breakdown
│
└── payer_sources/
    ├── aetna/
    ├── cigna/
    ├── humana/
    ├── blue_cross_blue_shield/
    └── unitedhealthcare/
        ├── provider_manual.txt
        ├── phone_transcript.txt
        ├── web_page.txt
        └── denial_letter.txt
```

---

## Running Locally

**Backend**
```bash
cd backend
pip install -r requirements.txt
# Set ANTHROPIC_API_KEY in a .env file
uvicorn main:app --reload --port 8000
```

**Frontend**
```bash
cd frontend
npm install
npm run dev          # proxies /api to localhost:8000
```

Open `http://localhost:5173`, select a payer, and watch the pipeline run.

---

## Key Design Decisions

**Why SSE over WebSockets?** The pipeline is strictly server-push — the client never needs to send mid-stream messages. SSE is simpler, HTTP/1.1 compatible, and automatically reconnects.

**Why stream judge tokens?** Latency. The judge prompt is long and the output can be 600+ tokens. Streaming means the user sees reasoning appear immediately rather than waiting 15–20 seconds for a complete response.

**Why localStorage caching?** PA routing instructions for a given payer change infrequently. A 24-hour cache eliminates redundant LLM calls for repeated lookups, which otherwise cost ~$0.05–0.15 per run in API fees.

**Why separate the judge from the source agents?** Source agents are optimized for extraction (structured output, schema-constrained). The judge is optimized for reasoning (free-form streaming, explicit rubric). Mixing these concerns in one prompt degrades both.

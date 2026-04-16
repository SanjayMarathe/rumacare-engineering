from pydantic import BaseModel, Field
from typing import Optional, List, Annotated
from typing_extensions import TypedDict
from operator import add


# ── Structured output schemas for LLM calls ──────────────────────────────────

class GeneralAuth(BaseModel):
    submission_method: str = Field(description="Primary method to submit PA (fax, portal, phone, or combination)")
    fax_number: Optional[str] = Field(None, description="Fax number for PA submissions")
    portal_url: Optional[str] = Field(None, description="Online portal URL for PA submissions")
    phone_number: Optional[str] = Field(None, description="Phone number for PA inquiries")
    required_documents: List[str] = Field(default_factory=list, description="List of required documents for any PA")
    turnaround_standard: str = Field(description="Standard processing turnaround time")
    turnaround_urgent: Optional[str] = Field(None, description="Urgent processing turnaround time")
    restrictions: List[str] = Field(default_factory=list, description="Restrictions or special requirements")
    source_date: str = Field(description="Date of this source document (extract from metadata header)")
    source_notes: str = Field(default="", description="Any important notes about current vs outdated info")


class DrugAuth(BaseModel):
    drug_name: str = Field(description="Name of the drug this applies to")
    steps: List[str] = Field(default_factory=list, description="Step-by-step instructions for PA submission")
    special_requirements: List[str] = Field(default_factory=list, description="Drug-specific special requirements")
    auth_period: Optional[str] = Field(None, description="Authorization period (e.g., 6 months, 12 months)")
    step_therapy_required: bool = Field(False, description="Whether step therapy documentation is required")
    notes: List[str] = Field(default_factory=list, description="Additional notes or warnings")


# ── LangGraph pipeline state ──────────────────────────────────────────────────

class PipelineState(TypedDict):
    payer: str
    drug: str
    source_extractions: Annotated[List[dict], add]   # parallel reducer
    conflict_analysis: Optional[dict]
    final_judgment: Optional[dict]


# ── API request / response ────────────────────────────────────────────────────

class ReconcileRequest(BaseModel):
    payer: str
    drug: str = ""


# ── Payer directory name mapping ──────────────────────────────────────────────

PAYER_DIR_MAP = {
    "Aetna": "aetna",
    "UnitedHealthcare": "unitedhealthcare",
    "Cigna": "cigna",
    "Blue Cross Blue Shield": "blue_cross_blue_shield",
    "Humana": "humana",
}

SOURCE_FILES = [
    ("provider_manual.txt", "provider_manual"),
    ("phone_transcript.txt", "phone_transcript"),
    ("web_page.txt", "web_page"),
    ("denial_letter.txt", "denial_letter"),
]

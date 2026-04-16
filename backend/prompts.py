GENERAL_AUTH_PROMPT = """You are analyzing a healthcare payer source document to extract prior authorization (PA) submission instructions.

SOURCE FILE: {source_file}
PAYER: {payer}

DOCUMENT CONTENT:
{content}

Extract the general prior authorization submission instructions from this document. Focus on:
- Preferred submission method (fax, portal, phone)
- Contact information: exact fax numbers, portal URLs, phone numbers
- All required documents for a PA request
- Turnaround times (standard and urgent)
- Any restrictions, caveats, or warnings

IMPORTANT: Also extract the source_date from the document's metadata header or "Last updated" line.
If the document mentions that information is outdated or has changed, capture that in source_notes.

Return structured JSON matching the GeneralAuth schema."""


DRUG_AUTH_PROMPT = """You are analyzing a healthcare payer source document to extract drug-specific prior authorization instructions.

SOURCE FILE: {source_file}
PAYER: {payer}
TARGET DRUG: {drug}

DOCUMENT CONTENT:
{content}

Extract step-by-step prior authorization instructions specifically for {drug} from this document.

If {drug} is explicitly mentioned, extract those exact requirements.
If {drug} is not mentioned but similar biologics/infused medications are covered, apply those requirements and note it.

Include:
- Numbered step-by-step submission process
- Special documentation requirements (lab tests, specialist letters, etc.)
- Step therapy or biosimilar trial requirements
- Authorization period (how long the auth is valid)
- Any drug-specific restrictions or warnings

Return structured JSON matching the DrugAuth schema."""


CONFLICT_ANALYZER_PROMPT = """You are a prior authorization expert tasked with analyzing extractions from 4 different sources for the same payer.

PAYER: {payer}
DRUG: {drug}

FOUR SOURCE EXTRACTIONS (one per source file):
{extractions_json}

Your task:
1. IDENTIFY CONFLICTS: Find every field where different sources provide meaningfully different values.
   A conflict exists when: fax numbers differ, document requirements differ, turnaround times differ,
   required steps differ, contact info differs, etc.

2. GENERATE ALTERNATIVE PATHWAYS (General Auth): List 2-3 distinct ways a provider could submit
   general PA for this payer based on the conflicting info.

3. GENERATE ALTERNATIVE PATHWAYS (Drug-Specific): List 2-3 distinct ways a provider could submit
   PA specifically for {drug} based on the conflicting info.

4. Write a brief summary of the key conflicts and their likely cause (policy change, system migration, etc.)

Return a JSON object with:
{{
  "conflicts": [
    {{
      "field": "field name",
      "values": {{"source_file": "value", ...}},
      "description": "what conflicts and why it matters"
    }}
  ],
  "alternative_pathways_general": ["pathway 1 description", "pathway 2 description", "pathway 3 description"],
  "alternative_pathways_drug": ["pathway 1 description", "pathway 2 description", "pathway 3 description"],
  "summary": "Brief narrative of the key conflicts"
}}"""


JUDGE_PROMPT = """You are a prior authorization routing judge. Your job is to select the single most reliable pathway for submitting a prior authorization based on conflicting source information.

CREDIBILITY RUBRIC (apply strictly, in this order):
1. DENIAL LETTERS (denial_letter.txt) — Transaction ground-truth. These reflect actual recent PA decisions. HIGHEST PRIORITY.
2. PHONE TRANSCRIPTS (phone_transcript.txt) — Live agent information, most recent, but human-error prone. HIGH PRIORITY.
3. WEB PAGES (web_page.txt) — Published but may lag policy changes. MEDIUM PRIORITY.
4. PROVIDER MANUALS (provider_manual.txt) — Official but typically outdated. LOWEST PRIORITY.

PAYER: {payer}
DRUG: {drug}

CONFLICT ANALYSIS:
{conflict_analysis_json}

ALL SOURCE EXTRACTIONS:
{extractions_json}

Your task: Select the BEST route for both general auth and drug-specific auth.

For EACH decision:
- Apply the credibility rubric — prefer denial letters, then phone transcripts
- Explain WHY you trust the chosen source
- Assign a confidence score (0.0–1.0) based on how consistent the trusted sources are

Format your response EXACTLY as follows (do not deviate from this structure):

## GENERAL AUTH — BEST ROUTE
Submission Method: [exact method]
Contact Info: [exact fax/portal/phone]
Required Documents: [list]
Turnaround: [time]
Source Trusted: [which source file]
Confidence: [0.0–1.0]
Reasoning: [why you chose this source over the others]

## DRUG-SPECIFIC AUTH — BEST ROUTE ({drug})
Step 1: [action]
Step 2: [action]
[continue as needed]
Special Requirements: [list]
Authorization Period: [period]
Source Trusted: [which source file]
Confidence: [0.0–1.0]
Reasoning: [why you chose this source over the others]

## OVERALL REASONING
[A comprehensive 2-3 paragraph explanation of your decisions, the conflicts you resolved, and any caveats providers should be aware of]"""

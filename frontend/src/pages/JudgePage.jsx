import { useLocation, useNavigate, Link } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import jsPDF from 'jspdf'

const CREDIBILITY_TIERS = [
  { file: 'denial_letter.txt',    label: 'Denial Letter',    tier: 'Highest', stars: 4, color: '#dc2626', bg: '#fef2f2' },
  { file: 'phone_transcript.txt', label: 'Phone Transcript', tier: 'High',    stars: 3, color: '#0891b2', bg: '#ecfeff' },
  { file: 'web_page.txt',         label: 'Web Page',         tier: 'Medium',  stars: 2, color: '#059669', bg: '#ecfdf5' },
  { file: 'provider_manual.txt',  label: 'Provider Manual',  tier: 'Lowest',  stars: 1, color: '#6366f1', bg: '#eef2ff' },
]

// ── Parsing ───────────────────────────────────────────────────────────────────

function parseJudgeText(text) {
  if (!text) return {}
  const sections = {}
  const parts = text.split(/^## /m)
  for (const part of parts) {
    if (!part.trim()) continue
    const nl = part.indexOf('\n')
    const title = part.slice(0, nl).trim()
    const body = part.slice(nl + 1).trim()
    sections[title] = parseKV(body)
    sections[title]._raw = body
  }
  return sections
}

function parseKV(body) {
  const fields = {}
  const steps = []
  for (const line of body.split('\n')) {
    const t = line.trim()
    if (!t) continue
    const sm = t.match(/^Step\s+\d+:\s+(.+)/)
    if (sm) { steps.push(sm[1]); continue }
    const ci = t.indexOf(':')
    if (ci > 0) {
      const k = t.slice(0, ci).trim()
      const v = t.slice(ci + 1).trim()
      if (v && k.length < 40) fields[k] = v
    }
  }
  if (steps.length) fields['_steps'] = steps
  return fields
}

// ── PDF export ────────────────────────────────────────────────────────────────

function exportPDF(payer, judgeText, judgeVerdict, sections) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const margin = 16
  const cw = W - margin * 2
  let y = margin

  function nl(extra = 3) { y += extra }
  function checkPage() { if (y > 275) { doc.addPage(); y = margin } }

  function h1(txt) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16)
    const lines = doc.splitTextToSize(txt, cw)
    doc.text(lines, margin, y); y += lines.length * 7; nl(4); checkPage()
  }
  function h2(txt) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12)
    doc.setDrawColor(226, 232, 240); doc.line(margin, y + 1, margin + cw, y + 1)
    const lines = doc.splitTextToSize(txt, cw)
    doc.text(lines, margin, y); y += lines.length * 5.5; nl(3); checkPage()
  }
  function body(txt, indent = 0) {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
    const lines = doc.splitTextToSize(txt, cw - indent)
    doc.text(lines, margin + indent, y); y += lines.length * 4.5; nl(1); checkPage()
  }
  function kv(label, value) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9)
    const lw = doc.getTextWidth(label + ': ')
    doc.text(label + ': ', margin, y)
    doc.setFont('helvetica', 'normal')
    const lines = doc.splitTextToSize(value, cw - lw)
    doc.text(lines, margin + lw, y); y += lines.length * 4.2; nl(1); checkPage()
  }

  // Cover
  doc.setFillColor(59, 130, 246)
  doc.rect(0, 0, W, 28, 'F')
  doc.setTextColor(255, 255, 255)
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14)
  doc.text('PA Reconciliation — Judge Verdict', margin, 12)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10)
  doc.text(`${payer}  ·  Generated ${new Date().toLocaleDateString()}`, margin, 20)
  doc.setTextColor(30, 41, 59)
  y = 40

  // Verdict summary
  if (judgeVerdict) {
    h2('EVALUATION SUMMARY')
    if (judgeVerdict.source_general) kv('Trusted Source (General Auth)', judgeVerdict.source_general)
    if (judgeVerdict.source_drug) kv('Trusted Source (Drug Auth)', judgeVerdict.source_drug)
    if (judgeVerdict.confidence_general != null) kv('Confidence — General Auth', `${Math.round(judgeVerdict.confidence_general * 100)}%`)
    if (judgeVerdict.confidence_drug != null) kv('Confidence — Drug Auth', `${Math.round(judgeVerdict.confidence_drug * 100)}%`)
    nl(4)
  }

  // Sections from judge text
  for (const [title, data] of Object.entries(sections)) {
    if (title.startsWith('OVERALL')) continue
    h2(title)
    const steps = data['_steps']
    if (steps?.length) {
      steps.forEach((s, i) => body(`${i + 1}. ${s}`, 4))
      nl(2)
    }
    for (const [k, v] of Object.entries(data)) {
      if (k.startsWith('_')) continue
      kv(k, v)
    }
    nl(4)
  }

  // Overall reasoning
  const reasoningKey = Object.keys(sections).find(k => k.includes('OVERALL'))
  if (reasoningKey) {
    h2('OVERALL REASONING')
    const raw = sections[reasoningKey]._raw || ''
    raw.split('\n').filter(l => l.trim()).forEach(para => { body(para); nl(2) })
  }

  // Footer
  const pages = doc.internal.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8)
    doc.setTextColor(148, 163, 184)
    doc.text(`PA Reconciliation Pipeline  ·  ${payer}  ·  Page ${i} of ${pages}`, margin, 291)
  }

  doc.save(`verdict-${payer.toLowerCase().replace(/\s+/g, '-')}.pdf`)
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ConfidenceBar({ label, value }) {
  const pct = Math.round((value || 0) * 100)
  const color = pct >= 80 ? '#22c55e' : pct >= 60 ? '#f59e0b' : '#ef4444'
  return (
    <div className="conf-bar-row">
      <span className="conf-bar-label">{label}</span>
      <div className="conf-bar-track">
        <div className="conf-bar-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="conf-bar-pct" style={{ color }}>{pct}%</span>
    </div>
  )
}

function Stars({ count }) {
  return (
    <span className="star-row">
      {[1, 2, 3, 4].map(i => <span key={i} style={{ color: i <= count ? '#f59e0b' : '#e2e8f0' }}>★</span>)}
    </span>
  )
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function JudgePage() {
  const location = useLocation()
  const navigate = useNavigate()
  const { judgeText, judgeVerdict, payer } = location.state || {}

  if (!judgeText && !judgeVerdict) { navigate('/'); return null }

  const sections = parseJudgeText(judgeText)
  const generalKey = Object.keys(sections).find(k => k.includes('GENERAL AUTH'))
  const drugKey    = Object.keys(sections).find(k => k.includes('DRUG'))
  const reasoningKey = Object.keys(sections).find(k => k.includes('OVERALL REASONING'))

  const generalSection  = generalKey ? sections[generalKey] : {}
  const overallReasoning = reasoningKey ? sections[reasoningKey]._raw : ''

  const trustedGeneral = judgeVerdict?.source_general || generalSection['Source Trusted'] || ''
  const trustedDrug    = judgeVerdict?.source_drug    || (drugKey ? sections[drugKey]?.['Source Trusted'] : '') || ''
  const generalTier    = CREDIBILITY_TIERS.find(t => t.file === trustedGeneral)

  return (
    <div className="judge-page">
      {/* Header */}
      <div className="judge-page-header">
        <Link to="/results" className="back-link" onClick={e => { e.preventDefault(); navigate(-1) }}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M13 8H3M7 4L3 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Back to Pipeline
        </Link>
        <div className="judge-page-title-block">
          <h1 className="results-title">{payer} <span style={{ color: '#3b82f6' }}>· Judge Verdict</span></h1>
          <p className="results-subtitle">LLM-as-Judge Evaluation Complete</p>
        </div>
        <div className="judge-header-actions">
          <span className="done-badge">Complete</span>
          <button
            className="pdf-btn"
            onClick={() => exportPDF(payer, judgeText, judgeVerdict, sections)}
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
              <path d="M4 13h8M8 2v8M5 7l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Download PDF
          </button>
        </div>
      </div>

      {/* 2×2 body */}
      <div className="judge-page-body">

        {/* Top-left: Credibility Hierarchy */}
        <div className="judge-card">
          <div className="judge-card-title">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M7 1l1.5 3.5L12 5l-2.5 2.5.5 3.5L7 9.5 4 11l.5-3.5L2 5l3.5-.5L7 1z" stroke="#f59e0b" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
            Credibility Hierarchy
          </div>
          <div className="credibility-list">
            {CREDIBILITY_TIERS.map(tier => {
              const chosen = tier.file === trustedGeneral || tier.file === trustedDrug
              return (
                <div key={tier.file} className={`cred-row ${chosen ? 'cred-row-chosen' : ''}`}
                  style={chosen ? { borderColor: tier.color, background: tier.bg } : {}}>
                  <Stars count={tier.stars} />
                  <div className="cred-row-info">
                    <span className="cred-label" style={{ color: tier.color }}>{tier.label}</span>
                    <span className="cred-tier">{tier.tier} Priority</span>
                  </div>
                  {chosen && <span className="chosen-badge" style={{ background: tier.color }}>Selected</span>}
                </div>
              )
            })}
          </div>
          {generalTier && (
            <div className="trusted-source-callout" style={{ borderColor: generalTier.color, background: generalTier.bg }}>
              <span className="trusted-source-label">Trusted Source</span>
              <span className="trusted-source-value" style={{ color: generalTier.color }}>{trustedGeneral}</span>
            </div>
          )}
        </div>

        {/* Top-right: Confidence */}
        <div className="judge-card">
          <div className="judge-card-title">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="1" y="7" width="3" height="6" rx="1" fill="#22c55e" />
              <rect x="5.5" y="4" width="3" height="9" rx="1" fill="#3b82f6" />
              <rect x="10" y="1" width="3" height="12" rx="1" fill="#f59e0b" />
            </svg>
            Confidence Scores
          </div>
          <div className="conf-bars">
            <ConfidenceBar label="General Auth" value={judgeVerdict?.confidence_general} />
            <ConfidenceBar label="Drug Auth"    value={judgeVerdict?.confidence_drug} />
          </div>
          <div className="conf-note">
            Confidence reflects source consistency — higher when multiple sources align with the trusted source.
          </div>
        </div>

        {/* Bottom-left: Recommended Route */}
        <div className="judge-card judge-card-route">
          <div className="judge-card-title">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M2 7h10M8 3l4 4-4 4" stroke="#3b82f6" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Recommended Route
          </div>
          {/* Render the GENERAL AUTH section as markdown */}
          {generalKey && (
            <div className="verdict-md">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {sections[generalKey]._raw}
              </ReactMarkdown>
            </div>
          )}
          {!generalKey && (
            <p style={{ color: '#94a3b8', fontSize: '0.82rem' }}>No route extracted.</p>
          )}
        </div>

        {/* Bottom-right: Overall Reasoning */}
        <div className="judge-card judge-card-reasoning">
          <div className="judge-card-title">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <rect x="2" y="2" width="10" height="10" rx="2" stroke="#6366f1" strokeWidth="1.2" />
              <path d="M4 5h6M4 7h6M4 9h4" stroke="#6366f1" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            Overall Reasoning
          </div>
          <div className="reasoning-body">
            {overallReasoning
              ? <div className="verdict-md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{overallReasoning}</ReactMarkdown></div>
              : <p style={{ color: '#94a3b8', fontSize: '0.82rem' }}>No overall reasoning captured.</p>
            }
          </div>
        </div>

      </div>
    </div>
  )
}

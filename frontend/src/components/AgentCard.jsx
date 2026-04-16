const SOURCE_LABELS = {
  'provider_manual.txt': { label: 'Provider Manual', color: '#6366f1', bg: '#eef2ff' },
  'phone_transcript.txt': { label: 'Phone Transcript', color: '#0891b2', bg: '#ecfeff' },
  'web_page.txt': { label: 'Web Page', color: '#059669', bg: '#ecfdf5' },
  'denial_letter.txt': { label: 'Denial Letter', color: '#dc2626', bg: '#fef2f2' },
}

function Spinner() {
  return (
    <svg className="spinner" width="16" height="16" viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="2" strokeDasharray="28" strokeDashoffset="10" />
    </svg>
  )
}

function FieldRow({ label, value }) {
  if (!value || (Array.isArray(value) && value.length === 0)) return null
  return (
    <div className="field-row">
      <span className="field-label">{label}</span>
      <span className="field-value">
        {Array.isArray(value) ? (
          <ul className="field-list">
            {value.map((item, i) => <li key={i}>{item}</li>)}
          </ul>
        ) : (
          String(value)
        )}
      </span>
    </div>
  )
}

function GeneralAuthSection({ data }) {
  return (
    <div className="auth-section">
      <h4 className="auth-section-title">General Auth</h4>
      <FieldRow label="Method" value={data.submission_method} />
      <FieldRow label="Fax" value={data.fax_number} />
      <FieldRow label="Portal" value={data.portal_url} />
      <FieldRow label="Phone" value={data.phone_number} />
      <FieldRow label="Documents" value={data.required_documents} />
      <FieldRow label="Turnaround" value={data.turnaround_standard} />
      <FieldRow label="Urgent" value={data.turnaround_urgent} />
      {data.source_notes && (
        <div className="source-note">
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <circle cx="6" cy="6" r="5" stroke="#f59e0b" strokeWidth="1.5" />
            <path d="M6 5v3M6 3.5v.5" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          {data.source_notes}
        </div>
      )}
    </div>
  )
}

function DrugAuthSection({ data }) {
  return (
    <div className="auth-section">
      <h4 className="auth-section-title">Drug Auth — {data.drug_name}</h4>
      {data.steps?.length > 0 && (
        <div className="steps-list">
          {data.steps.map((step, i) => (
            <div key={i} className="step-item">
              <span className="step-num">{i + 1}</span>
              <span>{step}</span>
            </div>
          ))}
        </div>
      )}
      <FieldRow label="Special Reqs" value={data.special_requirements} />
      <FieldRow label="Auth Period" value={data.auth_period} />
      {data.step_therapy_required && (
        <div className="badge badge-warning">Step therapy required</div>
      )}
    </div>
  )
}

export default function AgentCard({ title, status, generalAuth, drugAuth }) {
  const meta = SOURCE_LABELS[title] || { label: title, color: '#6b7280', bg: '#f9fafb' }

  return (
    <div className={`agent-card ${status}`}>
      <div className="agent-card-header" style={{ borderColor: meta.color }}>
        <div className="agent-title-row">
          <span className="agent-title-badge" style={{ background: meta.bg, color: meta.color }}>
            {meta.label}
          </span>
          <span className="agent-filename">{title}</span>
        </div>
        <div className="agent-status">
          {status === 'idle' && <span className="status-dot idle" />}
          {status === 'running' && <><Spinner /><span className="status-text running">Running…</span></>}
          {status === 'complete' && (
            <>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <circle cx="7" cy="7" r="6" fill="#22c55e" />
                <path d="M4 7l2 2 4-4" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="status-text complete">Complete</span>
            </>
          )}
        </div>
      </div>

      <div className="agent-card-body">
        {status === 'idle' && (
          <p className="agent-waiting">Waiting to start…</p>
        )}
        {status === 'running' && !generalAuth && (
          <p className="agent-waiting">Extracting general auth instructions…</p>
        )}
        {status === 'running' && generalAuth && !drugAuth && (
          <>
            <GeneralAuthSection data={generalAuth} />
            <p className="agent-waiting">Extracting drug-specific instructions…</p>
          </>
        )}
        {(status === 'running' || status === 'complete') && generalAuth && drugAuth && (
          <>
            <GeneralAuthSection data={generalAuth} />
            <DrugAuthSection data={drugAuth} />
          </>
        )}
      </div>
    </div>
  )
}

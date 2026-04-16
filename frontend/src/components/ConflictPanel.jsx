const SOURCE_COLORS = {
  'provider_manual.txt': '#6366f1',
  'phone_transcript.txt': '#0891b2',
  'web_page.txt': '#059669',
  'denial_letter.txt': '#dc2626',
}

function ConflictRow({ conflict }) {
  return (
    <div className="conflict-row">
      <div className="conflict-field">{conflict.field}</div>
      {conflict.description && (
        <p className="conflict-description">{conflict.description}</p>
      )}
      <div className="conflict-values">
        {Object.entries(conflict.values || {}).map(([src, val]) => (
          <div key={src} className="conflict-value-chip">
            <span
              className="conflict-src-dot"
              style={{ background: SOURCE_COLORS[src] || '#6b7280' }}
            />
            <span className="conflict-src">{src}</span>
            <span className="conflict-val">{String(val)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ConflictPanel({ data }) {
  if (!data) return null

  const { conflicts = [], alternative_pathways_general = [], alternative_pathways_drug = [], summary = '' } = data

  return (
    <div className="conflict-panel">
      <div className="panel-header">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <path d="M10 2L2 17h16L10 2z" stroke="#f59e0b" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M10 8v4M10 14v.5" stroke="#f59e0b" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <h2>Conflict Analysis</h2>
        <span className="conflict-count">{conflicts.length} conflict{conflicts.length !== 1 ? 's' : ''} found</span>
      </div>

      {summary && <p className="conflict-summary">{summary}</p>}

      {conflicts.length > 0 && (
        <div className="conflicts-list">
          {conflicts.map((c, i) => (
            <ConflictRow key={i} conflict={c} />
          ))}
        </div>
      )}

      <div className="pathways-grid">
        {alternative_pathways_general.length > 0 && (
          <div className="pathways-section">
            <h3>Alternative General Auth Pathways</h3>
            <ol className="pathways-list">
              {alternative_pathways_general.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ol>
          </div>
        )}
        {alternative_pathways_drug.length > 0 && (
          <div className="pathways-section">
            <h3>Alternative Drug Auth Pathways</h3>
            <ol className="pathways-list">
              {alternative_pathways_drug.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  )
}

function ConfidenceBadge({ value, label }) {
  const pct = Math.round((value || 0) * 100)
  const color = pct >= 85 ? '#22c55e' : pct >= 65 ? '#f59e0b' : '#ef4444'
  return (
    <div className="confidence-badge" style={{ borderColor: color }}>
      <span className="confidence-label">{label}</span>
      <span className="confidence-value" style={{ color }}>{pct}%</span>
    </div>
  )
}

export default function JudgeVerdict({ streamText, verdict, isStreaming }) {
  if (!streamText && !isStreaming) return null

  return (
    <div className="judge-panel">
      <div className="panel-header">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
          <rect x="2" y="2" width="16" height="16" rx="3" stroke="#3b82f6" strokeWidth="1.5" />
          <path d="M6 7h8M6 10h8M6 13h5" stroke="#3b82f6" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <h2>Judge Verdict</h2>
        {isStreaming && (
          <span className="streaming-badge">
            <span className="streaming-dot" />
            Streaming…
          </span>
        )}
        {verdict && !isStreaming && (
          <span className="done-badge">Complete</span>
        )}
      </div>

      {verdict && (
        <div className="verdict-badges">
          <ConfidenceBadge value={verdict.confidence_general} label="General Auth Confidence" />
          <ConfidenceBadge value={verdict.confidence_drug} label="Drug Auth Confidence" />
          {verdict.source_general && (
            <div className="source-trust-badge">
              <span className="source-trust-label">General trusted source:</span>
              <span className="source-trust-value">{verdict.source_general}</span>
            </div>
          )}
          {verdict.source_drug && (
            <div className="source-trust-badge">
              <span className="source-trust-label">Drug trusted source:</span>
              <span className="source-trust-value">{verdict.source_drug}</span>
            </div>
          )}
        </div>
      )}

      <div className="judge-reasoning">
        <pre className="reasoning-text">{streamText}</pre>
        {isStreaming && <span className="cursor-blink">▋</span>}
      </div>
    </div>
  )
}

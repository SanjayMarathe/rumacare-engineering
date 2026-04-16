import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

const PAYERS = [
  'Aetna',
  'UnitedHealthcare',
  'Cigna',
  'Blue Cross Blue Shield',
  'Humana',
]

export default function Home() {
  const navigate = useNavigate()
  const [payer, setPayer] = useState('')

  function handleSubmit(e) {
    e.preventDefault()
    if (!payer) return
    navigate('/results', { state: { payer } })
  }

  return (
    <div className="home-container">
      <div className="home-card">
        <div className="home-header">
          <div className="home-logo">
            <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="8" fill="#3b82f6" />
              <path d="M8 16h16M16 8v16" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </div>
          <div>
            <h1 className="home-title">PA Reconciliation Pipeline</h1>
            <p className="home-subtitle">Multi-source prior authorization route finder</p>
          </div>
        </div>

        <div className="home-description">
          <p>
            Select an insurance payer to run the 3-stage LLM pipeline. Four source agents
            (manual, transcript, web, denial letter) extract auth instructions in parallel,
            a conflict analyzer identifies discrepancies, and a judge selects the most
            credible route.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="home-form">
          <div className="form-group">
            <label htmlFor="payer">Insurance Payer</label>
            <select
              id="payer"
              value={payer}
              onChange={e => setPayer(e.target.value)}
              required
            >
              <option value="">Select a payer…</option>
              {PAYERS.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            className="run-btn"
            disabled={!payer}
          >
            Run Pipeline
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>

        <div className="pipeline-stages">
          <div className="stage">
            <span className="stage-num">1</span>
            <div>
              <strong>4 Source Agents</strong>
              <p>Manual · Transcript · Web · Denial Letter</p>
            </div>
          </div>
          <div className="stage-arrow">→</div>
          <div className="stage">
            <span className="stage-num">2</span>
            <div>
              <strong>Conflict Analyzer</strong>
              <p>Detects field-level conflicts</p>
            </div>
          </div>
          <div className="stage-arrow">→</div>
          <div className="stage">
            <span className="stage-num">3</span>
            <div>
              <strong>Judge LLM</strong>
              <p>Credibility-ranked best route</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

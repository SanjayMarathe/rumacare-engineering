import { useEffect, useReducer, useRef, useState } from 'react'
import { useLocation, useNavigate, Link } from 'react-router-dom'
import AgentCard from '../components/AgentCard.jsx'
import ConflictPanel from '../components/ConflictPanel.jsx'
import AgentConversation from '../components/AgentConversation.jsx'

const SOURCE_FILES = [
  'provider_manual.txt',
  'phone_transcript.txt',
  'web_page.txt',
  'denial_letter.txt',
]

const SOURCE_COLORS = {
  'provider_manual.txt': '#6366f1',
  'phone_transcript.txt': '#0891b2',
  'web_page.txt': '#059669',
  'denial_letter.txt': '#dc2626',
}

const SOURCE_LABELS = {
  'provider_manual.txt': 'Provider Manual',
  'phone_transcript.txt': 'Phone Transcript',
  'web_page.txt': 'Web Page',
  'denial_letter.txt': 'Denial Letter',
}

// ── Cache helpers ─────────────────────────────────────────────────────────────

const CACHE_TTL = 24 * 60 * 60 * 1000 // 24 h

function cacheKey(payer) {
  return `pa_${payer.toLowerCase().replace(/\s+/g, '_')}`
}

function loadCache(payer) {
  try {
    const raw = localStorage.getItem(cacheKey(payer))
    if (!raw) return null
    const d = JSON.parse(raw)
    if (Date.now() - d.timestamp > CACHE_TTL) { localStorage.removeItem(cacheKey(payer)); return null }
    return d
  } catch { return null }
}

function saveCache(payer, data) {
  try { localStorage.setItem(cacheKey(payer), JSON.stringify({ ...data, timestamp: Date.now() })) } catch {}
}

function clearCache(payer) {
  try { localStorage.removeItem(cacheKey(payer)) } catch {}
}

// ── Reducer ───────────────────────────────────────────────────────────────────

const initialState = {
  agents: Object.fromEntries(SOURCE_FILES.map(f => [f, { status: 'idle', generalAuth: null, drugAuth: null }])),
  conflictData: null,
  judgeText: '',
  judgeVerdict: null,
  judgeStreaming: false,
  error: null,
  done: false,
  messages: [],
}

function msg(id, agent, type, text) {
  return { id, agent, type, text }
}

function reducer(state, action) {
  const mid = state.messages.length

  switch (action.type) {
    case 'HYDRATE':
      return { ...initialState, ...action.data, done: true, judgeStreaming: false }

    case 'AGENT_START':
      return {
        ...state,
        agents: { ...state.agents, [action.agent]: { ...state.agents[action.agent], status: 'running' } },
        messages: [...state.messages, msg(mid, action.agent, 'start',
          `Scanning ${SOURCE_LABELS[action.agent] || action.agent} for PA instructions…`)],
      }

    case 'AGENT_LLM1_COMPLETE': {
      const d = action.data
      const parts = [`${d.submission_method} submission`]
      if (d.fax_number) parts.push(`fax ${d.fax_number}`)
      if (d.portal_url) parts.push(`portal ${d.portal_url}`)
      if (d.turnaround_standard) parts.push(`${d.turnaround_standard} turnaround`)
      return {
        ...state,
        agents: { ...state.agents, [action.agent]: { ...state.agents[action.agent], generalAuth: d } },
        messages: [...state.messages, msg(mid, action.agent, 'info',
          `General auth found — ${parts.join(' · ')}`)],
      }
    }

    case 'AGENT_LLM2_COMPLETE': {
      const d = action.data
      const stepCount = d.steps?.length || 0
      const extras = []
      if (d.auth_period) extras.push(`auth period: ${d.auth_period}`)
      if (d.step_therapy_required) extras.push('step therapy required')
      return {
        ...state,
        agents: { ...state.agents, [action.agent]: { ...state.agents[action.agent], drugAuth: d } },
        messages: [...state.messages, msg(mid, action.agent, 'info',
          `Drug auth found — ${stepCount} step${stepCount !== 1 ? 's' : ''}${extras.length ? ` · ${extras.join(' · ')}` : ''}`)],
      }
    }

    case 'AGENT_COMPLETE':
      return { ...state, agents: { ...state.agents, [action.agent]: { ...state.agents[action.agent], status: 'complete' } } }

    case 'CONFLICT_COMPLETE': {
      const n = action.data.conflicts?.length || 0
      const summary = action.data.summary?.slice(0, 140) || ''
      return {
        ...state,
        conflictData: action.data,
        messages: [...state.messages, msg(mid, 'conflict_analyzer', n > 0 ? 'warning' : 'success',
          n > 0
            ? `Found ${n} conflict${n !== 1 ? 's' : ''} across sources — ${summary}`
            : 'Sources are consistent — no conflicts detected.')],
      }
    }

    case 'JUDGE_START':
      return {
        ...state,
        judgeStreaming: true,
        messages: [...state.messages, msg(mid, 'judge', 'judge',
          'Applying credibility rubric: Denial Letters > Phone Transcripts > Web Pages > Provider Manuals')],
      }

    case 'JUDGE_TOKEN':
      return { ...state, judgeText: state.judgeText + action.token }

    case 'JUDGE_COMPLETE':
      return { ...state, judgeVerdict: action.data, judgeStreaming: false }

    case 'DONE':
      return { ...state, done: true, judgeStreaming: false }

    case 'ERROR':
      return {
        ...state,
        error: action.message,
        judgeStreaming: false,
        messages: [...state.messages, msg(mid, 'judge', 'error', `Pipeline error: ${action.message}`)],
      }

    default:
      return state
  }
}

// ── Sub-components ────────────────────────────────────────────────────────────

function ChevronIcon({ open }) {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none"
      style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 0.2s', flexShrink: 0 }}>
      <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Spinner() {
  return (
    <svg className="spinner" width="13" height="13" viewBox="0 0 16 16" fill="none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="2" strokeDasharray="28" strokeDashoffset="10" />
    </svg>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export default function Results() {
  const location = useLocation()
  const navigate = useNavigate()
  const { payer } = location.state || {}
  const [state, dispatch] = useReducer(reducer, initialState)
  const abortRef = useRef(null)
  const [agentsOpen, setAgentsOpen] = useState(false)
  const [conflictOpen, setConflictOpen] = useState(false)
  const [fromCache, setFromCache] = useState(false)

  // Save to cache when done
  useEffect(() => {
    if (state.done && payer && !fromCache) {
      saveCache(payer, {
        agents: state.agents,
        conflictData: state.conflictData,
        judgeText: state.judgeText,
        judgeVerdict: state.judgeVerdict,
        messages: state.messages,
      })
    }
  }, [state.done])

  useEffect(() => {
    if (!payer) { navigate('/'); return }

    // Try cache first
    const cached = loadCache(payer)
    if (cached) {
      dispatch({ type: 'HYDRATE', data: cached })
      setFromCache(true)
      return
    }

    const controller = new AbortController()
    abortRef.current = controller

    async function runPipeline() {
      try {
        const res = await fetch('/api/reconcile', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ payer }),
          signal: controller.signal,
        })
        if (!res.ok) { dispatch({ type: 'ERROR', message: `Server error: ${res.status}` }); return }

        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          buffer += decoder.decode(value, { stream: true })
          const lines = buffer.split('\n')
          buffer = lines.pop()

          for (const line of lines) {
            const trimmed = line.trim()
            if (!trimmed.startsWith('data:')) continue
            const jsonStr = trimmed.slice(5).trim()
            if (!jsonStr) continue
            let m
            try { m = JSON.parse(jsonStr) } catch { continue }

            switch (m.event) {
              case 'agent_start':        dispatch({ type: 'AGENT_START',        agent: m.agent }); break
              case 'agent_llm1_complete':dispatch({ type: 'AGENT_LLM1_COMPLETE',agent: m.agent, data: m.data }); break
              case 'agent_llm2_complete':dispatch({ type: 'AGENT_LLM2_COMPLETE',agent: m.agent, data: m.data }); break
              case 'agent_complete':     dispatch({ type: 'AGENT_COMPLETE',     agent: m.agent }); break
              case 'conflict_complete':  dispatch({ type: 'CONFLICT_COMPLETE',  data: m.data }); break
              case 'judge_start':        dispatch({ type: 'JUDGE_START' }); break
              case 'judge_token':        dispatch({ type: 'JUDGE_TOKEN',        token: m.data.token }); break
              case 'judge_complete':     dispatch({ type: 'JUDGE_COMPLETE',     data: m.data }); break
              case 'done':               dispatch({ type: 'DONE' }); break
              case 'error':              dispatch({ type: 'ERROR',              message: m.data?.message || 'Unknown error' }); break
            }
          }
        }
      } catch (err) {
        if (err.name !== 'AbortError') dispatch({ type: 'ERROR', message: err.message })
      }
    }

    runPipeline()
    return () => controller.abort()
  }, [payer, navigate])

  const agentsDoneCount = SOURCE_FILES.filter(f => state.agents[f].status === 'complete').length
  const agentsRunningCount = SOURCE_FILES.filter(f => state.agents[f].status === 'running').length
  const conflictCount = state.conflictData?.conflicts?.length ?? 0

  function viewVerdict() {
    navigate('/judge', { state: { judgeText: state.judgeText, judgeVerdict: state.judgeVerdict, payer } })
  }

  function handleRerun() {
    clearCache(payer)
    setFromCache(false)
    navigate('/results', { state: { payer }, replace: true })
    window.location.reload()
  }

  return (
    <div className="results-page">
      {/* Header */}
      <div className="results-header">
        <Link to="/" className="back-link">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M13 8H3M7 4L3 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Back
        </Link>
        <div className="results-title-block">
          <h1 className="results-title">{payer}</h1>
          <p className="results-subtitle">PA Reconciliation Pipeline</p>
        </div>
        <div className="results-header-right">
          {fromCache && <span className="cache-badge">Cached result</span>}
          {fromCache && (
            <button className="rerun-btn" onClick={handleRerun}>Re-run analysis</button>
          )}
          {!state.done && !state.error && !fromCache && (
            <span className="status-running"><span className="pulse-dot" />Running</span>
          )}
          {state.done && !fromCache && <span className="status-done">Complete</span>}
          {state.error && <span className="status-error">Error</span>}
        </div>
      </div>

      {/* Main 2-column layout */}
      <div className="results-main">

        {/* Left sidebar: pipeline stages */}
        <div className="results-sidebar">
          {state.error && (
            <div className="error-banner"><strong>Error:</strong> {state.error}</div>
          )}

          {/* Stage 1 */}
          <div className="stage-accordion">
            <button className="stage-accordion-header" onClick={() => setAgentsOpen(o => !o)}>
              <span className="stage-badge">1</span>
              <span className="stage-acc-title">Source Agents</span>
              <div className="agent-status-dots">
                {SOURCE_FILES.map(f => (
                  <span key={f} className={`agent-dot ${state.agents[f].status}`}
                    style={state.agents[f].status !== 'idle' ? { background: SOURCE_COLORS[f] } : {}}
                    title={f}
                  />
                ))}
              </div>
              <span className="stage-acc-meta">
                {agentsRunningCount > 0 && <><Spinner /><span>{agentsRunningCount} running</span></>}
                {agentsRunningCount === 0 && agentsDoneCount > 0 && <span className="done-chip">{agentsDoneCount}/4</span>}
                {agentsDoneCount === 0 && agentsRunningCount === 0 && <span className="idle-chip">Waiting</span>}
              </span>
              <ChevronIcon open={agentsOpen} />
            </button>
            {agentsOpen && (
              <div className="stage-accordion-body">
                <div className="agents-grid-compact">
                  {SOURCE_FILES.map(f => (
                    <AgentCard key={f} title={f} status={state.agents[f].status}
                      generalAuth={state.agents[f].generalAuth} drugAuth={state.agents[f].drugAuth}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Stage 2 */}
          <div className="stage-accordion">
            <button className="stage-accordion-header"
              onClick={() => state.conflictData && setConflictOpen(o => !o)}
              style={{ cursor: state.conflictData ? 'pointer' : 'default' }}
            >
              <span className="stage-badge">2</span>
              <span className="stage-acc-title">Conflict Analysis</span>
              <span className="stage-acc-meta">
                {!state.conflictData && agentsDoneCount < 4 && <span className="idle-chip">Waiting</span>}
                {!state.conflictData && agentsDoneCount === 4 && <><Spinner /><span>Analyzing</span></>}
                {state.conflictData && <span className="conflict-chip">{conflictCount} conflict{conflictCount !== 1 ? 's' : ''}</span>}
              </span>
              {state.conflictData && <ChevronIcon open={conflictOpen} />}
            </button>
            {conflictOpen && state.conflictData && (
              <div className="stage-accordion-body">
                <ConflictPanel data={state.conflictData} />
              </div>
            )}
          </div>

          {/* Stage 3 */}
          <div className="stage-accordion stage-judge-box">
            <div className="stage-accordion-header" style={{ cursor: 'default' }}>
              <span className="stage-badge judge-badge">3</span>
              <span className="stage-acc-title">Judge LLM</span>
              <span className="llm-judge-tag">LLM-as-Judge</span>
              <span className="stage-acc-meta">
                {state.judgeStreaming && <><Spinner /><span>Evaluating</span></>}
                {state.done && <span className="done-chip">Done</span>}
                {!state.judgeStreaming && !state.done && <span className="idle-chip">Waiting</span>}
              </span>
            </div>
            {state.done && (
              <div style={{ padding: '0.625rem' }}>
                <button className="view-verdict-btn" onClick={viewVerdict}>
                  View Judge Verdict
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                    <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Agent conversation feed */}
        <AgentConversation
          messages={state.messages}
          judgeText={state.judgeText}
          judgeStreaming={state.judgeStreaming}
        />
      </div>
    </div>
  )
}

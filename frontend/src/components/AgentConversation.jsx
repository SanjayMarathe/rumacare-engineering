import { useEffect, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

const AGENT_META = {
  'provider_manual.txt':  { label: 'Manual Agent',     initials: 'M', color: '#6366f1' },
  'phone_transcript.txt': { label: 'Transcript Agent', initials: 'T', color: '#0891b2' },
  'web_page.txt':         { label: 'Web Agent',        initials: 'W', color: '#059669' },
  'denial_letter.txt':    { label: 'Denial Agent',     initials: 'D', color: '#dc2626' },
  'conflict_analyzer':    { label: 'Conflict Analyzer',initials: 'C', color: '#f59e0b' },
  'judge':                { label: 'Judge LLM',        initials: 'J', color: '#7c3aed' },
}

function Avatar({ agent }) {
  const meta = AGENT_META[agent] || { initials: '?', color: '#64748b' }
  return (
    <div className="conv-avatar" style={{ background: meta.color }}>
      {meta.initials}
    </div>
  )
}

function Bubble({ agent, text, type, isMarkdown }) {
  const meta = AGENT_META[agent] || { label: agent, color: '#64748b' }
  return (
    <div className={`conv-bubble-wrap ${type || ''}`}>
      <Avatar agent={agent} />
      <div className="conv-bubble">
        <span className="conv-sender" style={{ color: meta.color }}>{meta.label}</span>
        {isMarkdown
          ? <div className="conv-md"><ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown></div>
          : <p className="conv-text">{text}</p>
        }
      </div>
    </div>
  )
}

export default function AgentConversation({ messages, judgeText, judgeStreaming }) {
  const endRef = useRef(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, judgeText])

  return (
    <div className="conv-panel">
      <div className="conv-panel-header">
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
          <circle cx="4" cy="7" r="2.5" stroke="#3b82f6" strokeWidth="1.2" />
          <circle cx="10" cy="7" r="2.5" stroke="#059669" strokeWidth="1.2" />
          <path d="M6.5 7h1" stroke="#94a3b8" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        <span>Agent Collaboration</span>
        {judgeStreaming && (
          <span className="conv-live-badge">
            <span className="streaming-dot" />Live
          </span>
        )}
      </div>

      <div className="conv-messages">
        {messages.length === 0 && !judgeText && (
          <div className="conv-empty">
            <div className="conv-empty-icon">
              <span style={{ fontSize: '1.5rem' }}>⚡</span>
            </div>
            <p>Agents will appear here as they analyze sources…</p>
          </div>
        )}

        {messages.map(msg => (
          <Bubble key={msg.id} agent={msg.agent} text={msg.text} type={msg.type} />
        ))}

        {judgeText && (
          <div className={`conv-bubble-wrap judge-msg ${judgeStreaming ? 'streaming' : ''}`}>
            <Avatar agent="judge" />
            <div className="conv-bubble judge-bubble">
              <span className="conv-sender" style={{ color: '#7c3aed' }}>
                Judge LLM
                {judgeStreaming && <span className="conv-typing"> is evaluating…</span>}
              </span>
              <div className="conv-md judge-md">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{judgeText}</ReactMarkdown>
                {judgeStreaming && <span className="cursor-blink">▋</span>}
              </div>
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>
    </div>
  )
}

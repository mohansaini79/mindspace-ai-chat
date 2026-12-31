import mark from '../mark.svg'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, RefreshCw } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import 'highlight.js/styles/github-dark.css'

function Markdown({ children }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[rehypeHighlight]}
      components={{
        a: ({ href, children }) => (
          <a href={href} target="_blank" rel="noopener noreferrer">
            {children}
          </a>
        ),
        img: ({ alt }) => <span>{alt || 'Image'}</span>,
      }}
    >
      {children}
    </ReactMarkdown>
  )
}

export default function Messages({ messages, pending, options, busy, regenerate, setError }) {
  const end = useRef(null)
  const [copied, setCopied] = useState(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages, pending])
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(null), 1800)
    return () => clearTimeout(timer)
  }, [copied])

  async function copy(message) {
    try {
      await navigator.clipboard.writeText(message.content)
      setCopied(message.id)
    } catch {
      setError('Could not copy. Select the response and copy it manually.')
    }
  }
  return (
    <div className="message-list" role="log" aria-label="Messages">
      {messages.map((message, index) =>
        message.role === 'user' ? (
          <article className="bubble" key={message.id}>
            {message.content}
          </article>
        ) : (
          <article className="message assistant" key={message.id}>
            <img src={mark} width="30" height="30" alt="" className="self-start" />
            <div className="message-body">
              <div className="message-name">
                {options.find((p) => p.id === message.persona)?.name || 'Mindspace'}
              </div>
              <div className="markdown">
                <Markdown>{message.content}</Markdown>
              </div>
              <div className="message-actions">
                <button onClick={() => copy(message)}>
                  {copied === message.id ? (
                    <>
                      <Check size={15} /> Copied
                    </>
                  ) : (
                    <>
                      <Copy size={15} /> Copy
                    </>
                  )}
                </button>
                {index === messages.length - 1 && (
                  <button disabled={busy} onClick={regenerate}>
                    <RefreshCw size={15} /> Regenerate
                  </button>
                )}
              </div>
            </div>
          </article>
        ),
      )}
      {pending && (
        <>
          {!pending.regenerate && <article className="bubble">{pending.content}</article>}
          <div className="typing" role="status" aria-label="AI is thinking">
            <i />
            <i />
            <i />
          </div>
        </>
      )}
      <div ref={end} />
    </div>
  )
}

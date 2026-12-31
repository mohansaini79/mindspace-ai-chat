import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUp,
  ArrowUpRight,
  ChevronDown,
  CodeXml,
  Feather,
  GraduationCap,
  Menu,
  MicVocal,
  Moon,
  PanelLeft,
  Shuffle,
  Sparkles,
  Sun,
  X,
} from 'lucide-react'
import { request } from './api'
import Sidebar from './Sidebar'
import { VivaIntro, VivaProgress, VivaActions, ModeButton } from './VivaLab'
import { promptSets } from './prompts'

const Messages = lazy(() => import('./Messages'))

const icons = {
  general: Sparkles,
  coding: CodeXml,
  study: GraduationCap,
  interview: MicVocal,
  creative: Feather,
}

function PersonaPicker({ options, value, change, disabled }) {
  const Icon = icons[value] || Sparkles
  return (
    <label className="persona-wrap">
      <Icon size={16} />
      <select
        aria-label="AI persona"
        value={value}
        disabled={disabled || !options.length}
        onChange={(e) => change(e.target.value)}
      >
        {options.length ? (
          options.map((p) => (
            <option value={p.id} key={p.id}>
              {p.name}
            </option>
          ))
        ) : (
          <option value="general">Assistant</option>
        )}
      </select>
      <ChevronDown size={14} />
    </label>
  )
}

export default function Workspace({
  account,
  token,
  setup,
  signOut,
  openAuth,
  theme,
  toggleTheme,
  draft,
  setDraft,
  persona,
  setPersona,
  practice,
  setPractice,
}) {
  const [promptSet, setPromptSet] = useState(0)
  const [chats, setChats] = useState([])
  const [current, setCurrent] = useState(null)
  const [messages, setMessages] = useState([])
  const [pending, setPending] = useState(null)
  const [loading, setLoading] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [revision, setRevision] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const editor = useRef(null)
  const sequence = useRef(0)
  const alive = useRef(true)
  const busy = pending !== null || updating
  const options = setup?.personas || []
  const viva = current ? current.mode === 'viva' : practice
  const step = current?.viva_step || 0
  const finished = viva && step === 4
  const selected = options.find((p) => p.id === persona)
  const isEmpty = !messages.length && !pending && !loading

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      ++sequence.current
    }
  }, [])

  const call = useCallback(
    async (path, options) => {
      try {
        return await request('/api/conversations' + path, { ...options, token })
      } catch (err) {
        if (alive.current && err.status === 401 && !options?.signal?.aborted) signOut(true)
        throw err
      }
    },
    [token, signOut],
  )

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    const timer = setTimeout(
      async () => {
        try {
          const result = await call(query ? '?q=' + encodeURIComponent(query) : '', {
            signal: controller.signal,
          })
          if (!controller.signal.aborted) setChats(result.conversations)
        } catch (err) {
          if (!controller.signal.aborted) setError(err.message)
        }
      },
      query ? 220 : 0,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [query, revision, token, call])

  useEffect(() => {
    const input = editor.current
    if (!input) return
    input.style.height = 'auto'
    input.style.height = Math.min(input.scrollHeight, 180) + 'px'
  }, [draft, finished])

  useEffect(() => {
    const close = (e) => {
      if (e.key === 'Escape') setDrawer(false)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  function newChat(mode = 'chat') {
    setPractice(mode === 'viva')
    if (mode === 'viva') setPersona('interview')
    else if (viva) setPersona('general')
    ++sequence.current
    setCurrent(null)
    setMessages([])
    setDraft('')
    setQuery('')
    setLoading(false)
    setError('')
    setDrawer(false)
    editor.current?.focus()
  }

  async function openChat(id) {
    const ticket = ++sequence.current
    setLoading(true)
    setDrawer(false)
    setError('')
    try {
      const data = await call('/' + id)
      if (ticket !== sequence.current) return
      setCurrent(data.conversation)
      setPractice(data.conversation.mode === 'viva')
      setPersona(data.conversation.persona)
      setMessages(data.messages)
      setDraft('')
    } catch (err) {
      if (ticket === sequence.current) setError(err.message)
    } finally {
      if (ticket === sequence.current) setLoading(false)
    }
  }

  async function editChat(chat, changes) {
    setUpdating(true)
    setError('')
    try {
      const data = await call(
        '/' + chat.id,
        changes ? { method: 'PATCH', body: changes } : { method: 'DELETE' },
      )
      if (!alive.current) return
      // Reflect the confirmed edit immediately, then reconcile against server-side search.
      setChats((previous) =>
        changes
          ? previous.map((item) => (item.id === chat.id ? data.conversation : item))
          : previous.filter((item) => item.id !== chat.id),
      )
      if (changes?.title) setQuery('')
      if (current?.id === chat.id) {
        if (!changes) newChat()
        else {
          setCurrent(data.conversation)
          setPersona(data.conversation.persona)
        }
      }
      setRevision((n) => n + 1)
    } catch (err) {
      setError(err.message)
      setDrawer(false)
    } finally {
      setUpdating(false)
    }
  }

  function choose(value) {
    if (current) return editChat(current, { persona: value })
    setPersona(value)
  }

  async function submit(regenerate = false) {
    const content = draft.trim()
    if (busy || loading || (!regenerate && (finished || !content))) return
    if (!token) {
      openAuth()
      return
    }
    setError('')
    setPending({ regenerate, content })
    if (!regenerate) setDraft('')
    try {
      let chat = current
      if (!chat) {
        const result = await call('', {
          method: 'POST',
          body: { persona, mode: viva ? 'viva' : 'chat' },
        })
        chat = result.conversation
        setCurrent(chat)
      }
      const path = '/' + chat.id + (regenerate ? '/regenerate' : '/messages')
      const result = await call(path, {
        method: 'POST',
        body: regenerate ? { persona } : { content, persona },
      })
      if (!alive.current) return
      setMessages((prev) =>
        regenerate
          ? [...prev.slice(0, -1), result.assistant_message]
          : [...prev, result.user_message, result.assistant_message],
      )
      setCurrent(result.conversation)
      setQuery('')
    } catch (err) {
      if (alive.current && err.status !== 401) {
        if (!regenerate) setDraft(content)
        setError(err.message)
      }
    } finally {
      setPending(null)
      setRevision((n) => n + 1)
    }
  }

  const composer = (
    <div className="composer-area">
      {error && (
        <div className="error-box" role="alert">
          {error}
          <button aria-label="Dismiss error" onClick={() => setError('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {finished ? (
        <VivaActions messages={messages} busy={busy || loading} restart={() => newChat('viva')} />
      ) : (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <textarea
            ref={editor}
            aria-label="Message"
            rows={1}
            maxLength={12000}
            value={draft}
            placeholder={
              viva
                ? step
                  ? 'Answer in your own words…'
                  : 'What did you build, and how does it work?'
                : 'Ask anything…'
            }
            disabled={busy || loading}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div className="composer-bottom">
            {viva ? (
              <span className="viva-label">
                <MicVocal size={16} /> {step ? 'Interview Coach' : 'Start a 3-question viva'}
              </span>
            ) : (
              <PersonaPicker
                options={options}
                value={persona}
                change={choose}
                disabled={busy || loading}
              />
            )}
            <div className="flex items-center gap-3">
              {draft.length > 11000 && <span>{draft.length}/12000</span>}
              <button
                aria-label="Send message"
                type="submit"
                className="send-button"
                disabled={busy || loading || !draft.trim()}
              >
                {pending ? <span className="spinner" /> : <ArrowUp size={20} strokeWidth={2.4} />}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  )

  return (
    <div className={'app-shell' + (collapsed ? ' compact' : '')}>
      {drawer && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <Sidebar
        {...{
          account,
          chats,
          current,
          query,
          setQuery,
          drawer,
          openChat,
          newChat,
          editChat,
          signOut,
        }}
        preview={setup?.preview}
        openAuth={() => {
          setDrawer(false)
          openAuth()
        }}
        disabled={busy || loading}
        onClose={() => setDrawer(false)}
        onCollapse={() => setCollapsed(true)}
      />
      <main className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-toggle"
              aria-label="Open sidebar"
              onClick={() => setDrawer(true)}
            >
              <Menu size={21} />
            </button>
            {collapsed && (
              <button
                className="icon-button desktop-only"
                aria-label="Expand sidebar"
                onClick={() => setCollapsed(false)}
              >
                <PanelLeft size={18} />
              </button>
            )}
            <span className="top-title">
              {current?.title || (viva ? 'Viva Lab' : 'New conversation')}
            </span>
          </div>
          <div className="top-actions">
            <ModeButton
              viva={viva}
              disabled={busy || loading}
              switchMode={() => newChat(viva ? 'chat' : 'viva')}
            />
            <button
              className="icon-button theme-button"
              aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {!account && (
              <button className="signin" onClick={openAuth}>
                {setup?.preview ? 'Preview' : setup?.ready ? 'Sign in' : 'Connect services'}
              </button>
            )}
          </div>
        </header>
        {viva && !isEmpty && !loading && <VivaProgress step={step} />}
        {isEmpty ? (
          <div className="content empty">
            <section className="welcome">
              {viva ? (
                <VivaIntro
                  onExample={(text) => {
                    setDraft(text)
                    editor.current?.focus()
                  }}
                >
                  {composer}
                </VivaIntro>
              ) : (
                <>
                  <div className="art" aria-hidden="true">
                    {[12, 24, 38, 27, 50, 66, 46, 32, 51, 39, 23, 12].map((n, i) => (
                      <i key={i} style={{ height: n, animationDelay: i * 0.06 + 's' }} />
                    ))}
                  </div>
                  <h1>
                    {account
                      ? 'Welcome, ' + account.name.split(' ')[0]
                      : 'How can I help you today?'}
                  </h1>
                  <p>
                    {persona === 'general'
                      ? 'Ask a question or pick a prompt to edit.'
                      : selected?.description}
                  </p>
                  {composer}
                  <div className="prompt-heading">
                    <span>Quick prompts</span>
                    <button
                      onClick={() => setPromptSet((i) => (i + 1) % promptSets.length)}
                      aria-label="Shuffle prompts"
                    >
                      <Shuffle size={14} /> Shuffle
                    </button>
                  </div>
                  <div className="starter-grid" aria-live="polite">
                    {promptSets[promptSet].map(([id, title, prompt]) => {
                      const Icon = icons[id]
                      return (
                        <button
                          key={id}
                          className={'starter ' + id}
                          disabled={busy}
                          onClick={() => {
                            choose(id)
                            setDraft(prompt)
                            editor.current?.focus()
                          }}
                        >
                          <span>
                            <Icon size={19} />
                          </span>
                          <strong>{title}</strong>
                          <ArrowUpRight size={14} className="starter-arrow" />
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
            </section>
          </div>
        ) : (
          <>
            <div className="content">
              {loading ? (
                <div className="chat-loading" role="status">
                  <span className="spinner" /> Loading conversation
                </div>
              ) : (
                <Suspense
                  fallback={
                    <div role="status" className="chat-loading">
                      Loading messages…
                    </div>
                  }
                >
                  <Messages
                    {...{ messages, pending, options, busy, setError }}
                    regenerate={() => submit(true)}
                  />
                </Suspense>
              )}
            </div>
            {composer}
          </>
        )}
        <footer className="disclaimer">
          {account
            ? 'AI can make mistakes. Check important information.'
            : setup?.ready
              ? 'Sign in to send messages and save your chats.'
              : !setup
                ? 'Connecting to your workspace…'
                : setup.preview
                  ? 'Preview mode · Drafts stay in this tab. Chat is offline.'
                  : setup.offline
                    ? 'Chat server unavailable. Check the connection to try again.'
                    : 'Local preview · Connect services to send messages and save chats.'}
        </footer>
      </main>
    </div>
  )
}

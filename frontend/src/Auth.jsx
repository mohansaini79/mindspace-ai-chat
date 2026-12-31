import { useEffect, useRef, useState } from 'react'
import { ExternalLink, RefreshCw, X } from 'lucide-react'

export function Dialog({ title, children, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <section className="dialog-card">
        <div className="flex items-center justify-between gap-4">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  )
}

export function GoogleButton({ clientId, onCredential }) {
  const holder = useRef(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let cancelled = false
    const render = () => {
      if (cancelled) return
      const google = window.google?.accounts?.id
      if (!google || !holder.current) {
        setFailed(true)
        return
      }
      google.initialize({
        client_id: clientId,
        callback: (result) => {
          if (!cancelled) onCredential(result.credential)
        },
      })
      holder.current.replaceChildren()
      google.renderButton(holder.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: Math.min(300, holder.current.clientWidth || 260),
      })
    }
    const script = document.createElement('script')
    const fail = () => {
      if (!cancelled) setFailed(true)
    }
    if (window.google?.accounts?.id) render()
    else {
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = render
      script.onerror = fail
      document.head.appendChild(script)
    }
    return () => {
      cancelled = true
      script.remove()
    }
  }, [clientId, onCredential])
  return (
    <div className="google-button" ref={holder}>
      {failed && (
        <span role="alert">
          Google Sign-In failed to load. Check your connection and reopen this window.
        </span>
      )}
    </div>
  )
}

const providers = {
  MONGODB_URI: ['MongoDB Atlas connection', 'https://cloud.mongodb.com/'],
  GOOGLE_CLIENT_ID: ['Google web client ID', 'https://console.cloud.google.com/auth/clients'],
  GROQ_API_KEY: ['Groq API key', 'https://console.groq.com/keys'],
  GROQ_MODEL: ['Groq model', 'https://console.groq.com/docs/models'],
  JWT_SECRET_KEY: ['JWT signing secret'],
}

export function AuthDialog({ setup, onClose, onCredential, refresh, busy, error }) {
  if (setup?.preview) {
    return (
      <Dialog title="Dashboard preview" onClose={onClose}>
        <p>
          Try a persona, edit a prompt or prepare a project brief for Viva Lab. Your draft stays in
          this tab. Sign-in, AI replies and saved history need a connected chat server.
        </p>
        <button className="primary" onClick={onClose}>
          Back to my draft
        </button>
      </Dialog>
    )
  }
  const ready = setup?.ready
  const configuredId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  const conflict = configuredId && configuredId !== setup?.google_client_id
  return (
    <Dialog title={ready ? 'Sign in to Mindspace' : 'Connect your workspace'} onClose={onClose}>
      {ready ? (
        <>
          <p>Sign in with Google to send messages and keep your conversations synced.</p>
          {conflict ? (
            <p role="alert">The Google sign-in configuration does not match the server.</p>
          ) : busy ? (
            <div role="status">Signing in…</div>
          ) : (
            <GoogleButton clientId={setup.google_client_id} onCredential={onCredential} />
          )}
        </>
      ) : (
        <>
          {setup?.missing?.length ? (
            <>
              <p>
                Draft a prompt now. To enable sign-in, saved chats and AI replies, add the following
                to <code>backend/.env</code>.
              </p>
              <ul className="requirements">
                {setup.missing.map((key) => {
                  const [name, url] = providers[key] || [key]
                  return (
                    <li key={key}>
                      <div>
                        {url ? (
                          <a href={url} target="_blank" rel="noreferrer">
                            {name} <ExternalLink size={13} />
                          </a>
                        ) : (
                          name
                        )}
                        <code>{key}</code>
                      </div>
                    </li>
                  )
                })}
              </ul>
              <p>Save the file, then check again. Your draft stays here.</p>
            </>
          ) : (
            <p>Waiting for the chat server. Check that the backend is running.</p>
          )}
          <button className="primary" disabled={busy} onClick={refresh}>
            <RefreshCw size={15} /> Check connection
          </button>
        </>
      )}
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { AuthDialog } from './Auth'
import { request } from './api'
import { previewPersonas } from './prompts'
import Workspace from './Workspace'
import Landing from './Landing'

const TOKEN_KEY = 'mindspace-token'

export default function App() {
  const [route, setRoute] = useState(() => window.location.pathname)
  const navigate = useCallback((path, replace = false) => {
    if (window.location.pathname !== path) {
      window.history[replace ? 'replaceState' : 'pushState']({}, '', path)
    }
    setRoute(path)
    setModal(false)
  }, [])

  useEffect(() => {
    const back = () => {
      setRoute(window.location.pathname)
      setModal(false)
    }
    window.addEventListener('popstate', back)
    return () => window.removeEventListener('popstate', back)
  }, [])

  const [theme, setTheme] = useState(() => localStorage.getItem('mindspace-theme') || 'dark')
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '')
  const [account, setAccount] = useState(null)
  const [setup, setSetup] = useState(null)
  const [modal, setModal] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [practice, setPractice] = useState(false)
  const [draft, setDraft] = useState('')
  const [persona, setPersona] = useState('general')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('mindspace-theme', theme)
  }, [theme])

  const signOut = useCallback(
    (expired = false) => {
      sessionStorage.removeItem(TOKEN_KEY)
      setToken('')
      setAccount(null)
      setDraft('')
      setPersona('general')
      setPractice(false)
      setError(expired ? 'Your session expired. Sign in to continue.' : '')
      if (!expired) navigate('/', true)
      setModal(expired)
    },
    [navigate],
  )

  const refresh = useCallback(
    async (signal) => {
      setBusy(true)
      if (!signal) setError('')
      try {
        // An independent frontend build can display the workspace without a configured API.
        if (import.meta.env.PROD && !import.meta.env.VITE_API_URL) {
          setSetup({ ready: false, preview: true, personas: previewPersonas })
          return
        }
        const info = await request('/api/bootstrap', { signal })
        if (signal?.aborted) return
        setSetup(info)
        if (info.ready && token) {
          const data = await request('/api/auth/me', { token, signal })
          if (!signal?.aborted) setAccount(data.user)
        }
      } catch (err) {
        if (signal?.aborted) return
        if (err.status === 401) signOut(true)
        else {
          setError(err.message)
          setSetup({ ready: false, offline: true })
        }
      } finally {
        if (!signal?.aborted) setBusy(false)
      }
    },
    [token, signOut],
  )

  useEffect(() => {
    const controller = new AbortController()
    refresh(controller.signal)
    return () => controller.abort()
  }, [refresh])

  const signIn = useCallback(
    async (credential) => {
      setBusy(true)
      setError('')
      try {
        const data = await request('/api/auth/google/callback', {
          method: 'POST',
          body: { credential },
        })
        sessionStorage.setItem(TOKEN_KEY, data.token)
        setToken(data.token)
        setAccount(data.user)
        navigate('/chat')
      } catch (err) {
        setError(err.message)
      } finally {
        setBusy(false)
      }
    },
    [navigate],
  )

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const openAuth = () => {
    setError('')
    setModal(true)
  }

  // A distinct component per identity discards the previous user's history and in-flight state.
  return (
    <>
      {route !== '/chat' && route !== '/chat/' ? (
        <Landing
          {...{ theme, toggleTheme, setup, account, busy, error, openAuth }}
          onCredential={signIn}
          enter={() => navigate('/chat')}
        />
      ) : (
        <Workspace
          key={account?.id || 'guest'}
          account={account}
          token={account ? token : ''}
          theme={theme}
          toggleTheme={toggleTheme}
          signOut={signOut}
          setup={setup}
          openAuth={openAuth}
          draft={draft}
          setDraft={setDraft}
          persona={persona}
          setPersona={setPersona}
          practice={practice}
          setPractice={setPractice}
        />
      )}
      {modal && (
        <AuthDialog
          setup={setup}
          onClose={() => setModal(false)}
          onCredential={signIn}
          refresh={() => refresh()}
          busy={busy}
          error={error}
        />
      )}
    </>
  )
}

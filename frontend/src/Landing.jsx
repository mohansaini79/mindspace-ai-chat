import { ArrowUpRight, Moon, Sun } from 'lucide-react'
import { GoogleButton } from './Auth'
import mark from '../mark.svg'
import './landing.css'

// Layered contour lines frame the brand without loading a hero image.
function Wave() {
  return (
    <div className="wave" aria-hidden="true">
      <svg viewBox="0 0 1200 220" preserveAspectRatio="none">
        <defs>
          <linearGradient id="wave-stroke">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
            <stop offset="23%" stopColor="currentColor" stopOpacity=".7" />
            <stop offset="50%" stopColor="currentColor" stopOpacity=".18" />
            <stop offset="77%" stopColor="currentColor" stopOpacity=".7" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g stroke="url(#wave-stroke)" fill="none" strokeWidth=".9">
          {Array.from({ length: 22 }, (_, index) => {
            const y = index * 4
            const d = [
              'M 0',
              126 - y * 0.55,
              'C 155',
              195 - y * 1.8,
              '218',
              -15 + y * 2.1,
              '349',
              85 + y * 0.52,
              'S 489',
              169 - y * 1.2,
              '600 110 S 734',
              31 + y * 1.5,
              '852',
              119 - y * 0.29,
              'S 1055',
              197 - y * 1.9,
              '1200',
              73 + y * 0.7,
            ].join(' ')
            return <path key={index} d={d} />
          })}
        </g>
      </svg>
      <img src={mark} alt="" width="72" height="72" />
    </div>
  )
}

export default function Landing({
  theme,
  toggleTheme,
  setup,
  account,
  busy,
  error,
  openAuth,
  enter,
  onCredential,
}) {
  const configuredId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  const conflict = configuredId && configuredId !== setup?.google_client_id
  return (
    <main className="landing">
      <header>
        <div className="brand">
          <img src={mark} width="34" height="34" alt="" />
          Mindspace
        </div>
        <div className="flex items-center gap-3">
          <button
            className="icon-button theme-button"
            onClick={toggleTheme}
            aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="open-chat" onClick={enter}>
            Open dashboard <ArrowUpRight size={16} />
          </button>
        </div>
      </header>
      <section className="intro">
        <Wave />
        <h1>
          Make space for
          <br />
          <em>
            better ideas.
            <svg
              className="pencil"
              aria-hidden="true"
              viewBox="0 0 320 18"
              preserveAspectRatio="none"
            >
              <path
                d="M5 14 Q102 -1 309 6 C239 5 177 6 130 13"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </em>
        </h1>
        <p>
          Debug a project, revise for a viva, or practise your next interview with five AI personas.
        </p>
        <div className="entry">
          {account ? (
            <button className="primary" onClick={enter}>
              Continue to chats <ArrowUpRight size={17} />
            </button>
          ) : busy || !setup ? (
            <span role="status" aria-label="Connecting" className="spinner" />
          ) : setup.preview ? (
            <button className="primary" onClick={enter}>
              Explore the dashboard <ArrowUpRight size={17} />
            </button>
          ) : !setup.ready || conflict ? (
            <button className="primary" onClick={openAuth}>
              Connect services
            </button>
          ) : (
            <GoogleButton clientId={setup.google_client_id} onCredential={onCredential} />
          )}
        </div>
        {error && (
          <div className="error-box" role="alert">
            {error}
          </div>
        )}
        <small>
          {account
            ? 'Signed in as ' + account.name
            : setup?.preview
              ? 'Preview mode · Sign-in and AI replies require a connected server.'
              : 'Sign in to send messages and save your chats.'}
        </small>
      </section>
      <footer className="credit">
        <span>
          Developed by <strong>Mohan Saini</strong>
        </span>
        <i aria-hidden="true" /> <span>Megaminds IT Services</span>
      </footer>
    </main>
  )
}

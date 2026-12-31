import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Moon, Pause, Play, Sun } from 'lucide-react'
import { GoogleButton } from './Auth'
import mark from '../mark.svg'
import './landing.css'

// Interpolate the control points in SVG, without running React on every frame.
function curve(index, phase) {
  const depth = index / 21 - 0.5
  const t = phase + depth * 1.8
  const offset = (angle) => 38 * Math.sin(t + angle)
  return [
    `M 0 ${105 - 55 * depth}`,
    `C 140 ${115 - 138 * depth + offset(0)}, 212 ${75 + 158 * depth + offset(1)}, 346 ${108 + 48 * depth + offset(2)}`,
    `S 480 ${113 - 115 * depth + offset(3)}, 600 110`,
    `S 742 ${112 + 118 * depth + offset(4)}, 854 ${109 - 46 * depth + offset(5)}`,
    `S 1056 ${108 - 140 * depth + offset(6)}, 1200 ${105 + 54 * depth}`,
  ].join(' ')
}

const contours = Array.from({ length: 22 }, (_, index) => curve(index, 0))

function Wave({ paused }) {
  const surface = useRef(null)
  const phase = useRef(0)

  useEffect(() => {
    if (paused) return
    const paths = surface.current.querySelectorAll('path')
    let frame
    let last = performance.now()

    function draw(now) {
      // Limit jumps when the tab returns from the background. Pause keeps the phase.
      const elapsed = Math.max(0, Math.min(now - last, 80))
      phase.current += (elapsed / 5600) * Math.PI * 2
      last = now
      paths.forEach((path, index) => path.setAttribute('d', curve(index, phase.current)))
      frame = requestAnimationFrame(draw)
    }

    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [paused])

  return (
    <div className="wave" aria-hidden="true">
      <svg ref={surface} viewBox="0 0 1200 220" preserveAspectRatio="none">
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
          {contours.map((d, index) => (
            <path key={index} d={d} />
          ))}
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
  const [paused, setPaused] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
  )
  useEffect(() => {
    const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const sync = () => setPaused(preference.matches)
    preference?.addEventListener('change', sync)
    return () => preference?.removeEventListener('change', sync)
  }, [])
  const motionLabel = paused ? 'Play animation' : 'Pause animation'
  const configuredId = import.meta.env.VITE_GOOGLE_CLIENT_ID
  const conflict = configuredId && configuredId !== setup?.google_client_id
  return (
    <main className="landing" data-paused={paused}>
      <header>
        <div className="brand">
          <img src={mark} width="34" height="34" alt="" />
          Mindspace
        </div>
        <div className="flex items-center gap-3">
          <button
            className="icon-button theme-button"
            aria-label={motionLabel}
            title={motionLabel}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
          <button
            className="icon-button theme-button"
            onClick={toggleTheme}
            aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' theme'}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button className="open-chat" aria-label="Open dashboard" onClick={enter}>
            <span className="full-label">Open dashboard</span>
            <span className="short-label">Dashboard</span> <ArrowUpRight size={16} />
          </button>
        </div>
      </header>
      <section className="intro">
        <Wave paused={paused} />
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
                pathLength="1"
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

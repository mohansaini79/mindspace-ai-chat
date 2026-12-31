import { ArrowLeft, Check, Download, GraduationCap, RotateCcw } from 'lucide-react'
import './viva.css'

export function ModeButton({ viva, switchMode, disabled }) {
  return (
    <button
      className={'mode-button' + (viva ? ' active' : '')}
      onClick={switchMode}
      disabled={disabled}
    >
      {viva ? (
        <>
          <ArrowLeft size={15} /> New chat
        </>
      ) : (
        <>
          <GraduationCap size={17} /> Viva Lab
        </>
      )}
    </button>
  )
}

export function VivaIntro({ children, onExample }) {
  return (
    <>
      <div className="viva-emblem">
        <GraduationCap size={34} />
      </div>
      <h1>Rehearse your project viva</h1>
      <p>
        Describe a project. Answer three questions about how it works, the choices you made and what
        you tested.
      </p>
      {children}
      <div className="viva-example">
        <button
          onClick={() =>
            onExample(
              'I built Mindspace, a React and Flask dashboard with Google sign-in, MongoDB Atlas and Groq. Each account has private chats. A user can switch personas while keeping recent context.',
            )
          }
        >
          Try the Mindspace project brief
        </button>
        <small>Your answers become a revision sheet you can download.</small>
      </div>
    </>
  )
}

export function VivaProgress({ step }) {
  return (
    <div className="viva-progress" role="status">
      <strong>
        {step === 4
          ? 'Viva complete'
          : step
            ? 'Question ' + step + ' of 3'
            : 'Preparing your first question…'}
      </strong>
      {[1, 2, 3].map((n) => (
        <span key={n} className={step > n ? 'done' : step === n ? 'current' : ''} />
      ))}
    </div>
  )
}

function downloadNotes(messages) {
  const text = messages
    .map((message, i) => {
      const label =
        i === 0
          ? 'Project brief'
          : i === 7
            ? 'Review'
            : message.role === 'assistant'
              ? 'Question ' + (i + 1) / 2
              : 'Your answer ' + i / 2
      return label + '\n' + message.content
    })
    .join('\n\n')
  const url = URL.createObjectURL(
    new Blob(['Mindspace · Viva Lab\n\n' + text], { type: 'text/plain;charset=utf-8' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'mindspace-viva-notes.txt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function VivaActions({ messages, busy, restart }) {
  return (
    <div className="viva-actions">
      <span className="viva-label">
        <Check size={16} /> 3 answers saved
      </span>
      <button disabled={busy} onClick={restart}>
        <RotateCcw size={15} /> New viva
      </button>
      <button disabled={busy} className="primary" onClick={() => downloadNotes(messages)}>
        <Download size={15} /> Download notes
      </button>
    </div>
  )
}

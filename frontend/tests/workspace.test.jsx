import { beforeEach, expect, test, vi } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../src/App'
// Load the real Markdown highlighter before timing UI interactions on slower machines.
import '../src/Messages'

const personas = [
  'General Assistant',
  'Coding Expert',
  'Study Tutor',
  'Interview Coach',
  'Creative Writer',
].map((name, i) => ({ id: ['general', 'coding', 'study', 'interview', 'creative'][i], name }))
const info = { ready: true, google_client_id: 'public-test-client', personas }
const account = { id: 'a1', name: 'Sam', email: 'sam@example.invalid' }
const base = '/api/conversations'
const chat = {
  id: 'c1',
  persona: 'general',
  title: 'API design',
  updated_at: '2026-01-01T12:00:00Z',
}
const assistant = {
  id: 'm2',
  persona: 'coding',
  role: 'assistant',
  content: '**Result**\n\n~~~js\nconst x = 1\n~~~',
}
const prompt = { id: 'm1', role: 'user', content: 'Explain an API' }
let handler

function response(payload, status = 200) {
  return new Response(status === 204 ? null : JSON.stringify(payload), { status })
}
beforeEach(() => {
  window.history.replaceState({}, '', '/chat')
  handler = () => undefined
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path, options) => {
      const supplied = handler(path, options)
      if (supplied) return supplied
      if (path === '/api/bootstrap') return response(info)
      if (path === '/api/auth/me') return response({ user: account })
      if (path === base && options.method === 'GET') return response({ conversations: [] })
      throw new Error('Unexpected request')
    }),
  )
})
const button = (name) => screen.getByRole('button', { name })
const input = () => screen.getByRole('textbox', { name: 'Message' })
async function signedIn() {
  sessionStorage.setItem('mindspace-token', 'test-session')
  render(<App />)
  await screen.findByText('Welcome, Sam')
}

test('opens the landing page first and lets a visitor enter the dashboard', async () => {
  window.history.replaceState({}, '', '/')
  const user = userEvent.setup()
  render(<App />)
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
    /Make space for.*better ideas/,
  )
  await user.click(button('Open dashboard'))
  expect(window.location.pathname).toBe('/chat')
  expect(await screen.findByLabelText('Message')).toBeInTheDocument()
})

test('signed-out mode permits drafting, theme change and persona selection without sending a private request', async () => {
  const user = userEvent.setup()
  render(<App />)
  await screen.findByText('Sign in to send messages and save your chats.')
  await user.click(button('Build a REST API'))
  expect(input().value).toContain('REST API')
  expect(screen.getByLabelText('AI persona')).toHaveValue('coding')
  await user.click(button('Shuffle prompts'))
  expect(button('Debug a hook')).toBeInTheDocument()
  expect(input().value).toContain('REST API')
  await user.click(button('Switch to light theme'))
  expect(document.documentElement.dataset.theme).toBe('light')
  await user.click(button('Send message'))
  expect(await screen.findByRole('dialog')).toHaveTextContent('Sign in to Mindspace')
  expect(fetch.mock.calls.every(([path]) => path === '/api/bootstrap')).toBe(true)
  await user.click(button('Close'))
  expect(input().value).toContain('REST API')
})

test('sign-in callback preserves the current draft and starts a protected session', async () => {
  const user = userEvent.setup()
  let callback
  vi.stubGlobal('google', {
    accounts: {
      id: {
        initialize: (options) => {
          callback = options.callback
        },
        renderButton: (el) => {
          const b = document.createElement('button')
          b.textContent = 'Choose test identity'
          b.onclick = () => callback({ credential: 'identity' })
          el.appendChild(b)
        },
      },
    },
  })
  handler = (path, options) => {
    if (path === '/api/auth/google/callback' && JSON.parse(options.body).credential === 'identity')
      return response({ user: account, token: 'verified' })
  }
  render(<App />)
  await user.click(await screen.findByRole('button', { name: 'Revise SQL joins' }))
  await user.click(await screen.findByRole('button', { name: 'Sign in' }))
  await user.click(await screen.findByText('Choose test identity'))
  expect(await screen.findByText('Welcome, Sam')).toBeInTheDocument()
  expect(input().value).toContain('quiz')
  expect(sessionStorage.getItem('mindspace-token')).toBe('verified')
})

test('sends a real-shaped request, renders Markdown, copies and replaces only the last reply', async () => {
  const user = userEvent.setup()
  const events = []
  handler = (path, options) => {
    if (options.method !== 'POST') return
    events.push([path, JSON.parse(options.body), options.headers.Authorization])
    if (path === base) return response({ conversation: chat }, 201)
    if (path === base + '/c1/messages')
      return response({ conversation: chat, user_message: prompt, assistant_message: assistant })
    if (path === base + '/c1/regenerate')
      return response({
        conversation: chat,
        assistant_message: { ...assistant, content: 'Revised answer' },
      })
  }
  await signedIn()
  await user.selectOptions(screen.getByLabelText('AI persona'), 'coding')
  await user.type(input(), 'Explain an API{Enter}')
  expect((await screen.findByText('Result', {}, { timeout: 5000 })).tagName).toBe('STRONG')
  expect(document.querySelector('pre code .hljs-keyword')).toHaveTextContent('const')
  await user.click(button('Copy'))
  expect(await navigator.clipboard.readText()).toEqual(assistant.content)
  await user.click(button('Regenerate'))
  await screen.findByText('Revised answer')
  expect(screen.queryByText('Result')).toBeNull()
  expect(screen.getAllByText(prompt.content)).toHaveLength(1)
  expect(events[1]).toEqual([
    base + '/c1/messages',
    { content: prompt.content, persona: 'coding' },
    'Bearer test-session',
  ])
})

test('searches, opens, renames and deletes a conversation', async () => {
  let saved = { ...chat }
  const user = userEvent.setup()
  handler = (path, options) => {
    if (path.startsWith(base + '?q=') || path === base)
      return response({ conversations: saved ? [saved] : [] })
    if (path === base + '/c1') {
      if (options.method === 'DELETE') {
        saved = null
        return response(null, 204)
      }
      if (options.method === 'PATCH') saved = { ...saved, ...JSON.parse(options.body) }
      return response({ conversation: saved, messages: [prompt, assistant] })
    }
  }
  await signedIn()
  await user.type(screen.getByLabelText('Search conversations'), 'api')
  await waitFor(() => expect(fetch).toHaveBeenCalledWith(base + '?q=api', expect.anything()))
  await user.click(button(chat.title))
  await screen.findByText('Result')
  await user.click(button('Options for API design'))
  await user.click(button('Rename'))
  const field = screen.getByLabelText('Conversation title')
  await user.clear(field)
  await user.type(field, 'Renamed')
  expect(field).toHaveValue('Renamed')
  await user.click(button('Save'))
  await waitFor(() => expect(saved.title).toBe('Renamed'))
  await user.click(
    await screen.findByRole('button', { name: 'Options for Renamed' }, { timeout: 5000 }),
  )
  await user.click(button('Delete'))
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }))
  await screen.findByText('Welcome, Sam')
  expect(screen.queryByText('Result')).toBeNull()
  expect(saved).toBeNull()
})

test('keeps a failed prompt editable and clears private state on expiration', async () => {
  const user = userEvent.setup()
  let status = 502
  handler = (path, options) => {
    if (path === base && options.method === 'POST') return response({ conversation: chat }, 201)
    if (path.endsWith('/messages')) return response({ error: { message: 'Service busy' } }, status)
  }
  await signedIn()
  await user.type(input(), 'Try again{Enter}')
  await screen.findByRole('alert')
  expect(input()).toHaveValue('Try again')
  status = 401
  await user.click(button('Send message'))
  await screen.findByText(/Your session expired/)
  expect(sessionStorage.getItem('mindspace-token')).toBeNull()
  expect(screen.queryByText(account.email)).toBeNull()
})

test('Viva Lab uses the project brief, restores progress and exports completed notes', async () => {
  const user = userEvent.setup()
  let round = { ...chat, mode: 'viva', title: 'Viva · Library', persona: 'interview', viva_step: 0 }
  const transcript = []
  let created
  handler = (path, options) => {
    if (path === base && options.method === 'POST') {
      created = JSON.parse(options.body)
      return response({ conversation: round }, 201)
    }
    if (path === base) return response({ conversations: created ? [round] : [] })
    if (path === base + '/c1') return response({ conversation: round, messages: transcript })
    if (path.endsWith('/messages')) {
      const stage = round.viva_step + 1
      round = { ...round, viva_step: stage }
      const question = {
        id: 'reply' + stage,
        role: 'assistant',
        persona: 'interview',
        content: stage < 4 ? 'Prompt ' + stage : 'Review sheet',
      }
      const answer = {
        id: 'input' + stage,
        role: 'user',
        content: JSON.parse(options.body).content,
      }
      transcript.push(answer, question)
      return response({ conversation: round, user_message: answer, assistant_message: question })
    }
  }
  await signedIn()
  await user.click(button('Viva Lab'))
  await user.click(button('Try the Mindspace project brief'))
  expect(input().value).toContain('Mindspace')
  await user.click(button('Send message'))
  await screen.findByText('Question 1 of 3')
  expect(created).toMatchObject({ mode: 'viva', persona: 'interview' })
  await user.click(button('New conversation'))
  await user.click(await screen.findByRole('button', { name: round.title }))
  await screen.findByText('Question 1 of 3')
  for (const n of [1, 2, 3]) {
    await user.type(input(), 'A' + n + '{Enter}')
    await screen.findByText(n < 3 ? 'Question ' + (n + 1) + ' of 3' : 'Viva complete')
  }
  expect(screen.queryByLabelText('Message')).toBeNull()
  expect(screen.getByText('Review sheet')).toBeInTheDocument()
  const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    expect(this.download).toBe('mindspace-viva-notes.txt')
  })
  const makeUrl = vi.fn(() => 'blob:notes')
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = makeUrl
      static revokeObjectURL = vi.fn()
    },
  )
  await user.click(button('Download notes'))
  expect(save).toHaveBeenCalledOnce()
  expect(makeUrl.mock.calls[0][0].size).toBeGreaterThan(100)
  save.mockRestore()
  await user.click(button('New viva'))
  expect(input()).toHaveValue('')
})

test('a standalone preview keeps drafts local and never calls the API', async () => {
  vi.stubEnv('PROD', true)
  vi.stubEnv('VITE_API_URL', '')
  try {
    window.history.replaceState({}, '', '/')
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: 'Explore the dashboard' }))
    await user.click(button('Build a REST API'))
    expect(screen.getByLabelText('AI persona')).toHaveValue('coding')
    await user.click(button('Send message'))
    expect(screen.getByRole('dialog')).toHaveTextContent('Dashboard preview')
    await user.click(button('Back to my draft'))
    expect(input().value).toContain('REST API')
    expect(fetch).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllEnvs()
  }
})

test('landing respects reduced motion and lets the visitor start and pause the wave', async () => {
  window.history.replaceState({}, '', '/')
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  const user = userEvent.setup()
  render(<App />)
  const line = document.querySelector('.wave path')
  const initial = line.getAttribute('d')
  await user.click(button('Play animation'))
  await waitFor(() => expect(line.getAttribute('d')).not.toEqual(initial))
  await user.click(button('Pause animation'))
  const frozen = line.getAttribute('d')
  await new Promise((resolve) => requestAnimationFrame(resolve))
  expect(line.getAttribute('d')).toEqual(frozen)
  await user.click(button('Play animation'))
  await waitFor(() => expect(line.getAttribute('d')).not.toEqual(frozen))
})

// A single foreground process owns both servers. Ctrl+C stops them together.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, watch, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('.', import.meta.url))
const backend = join(root, 'backend')
const frontend = join(root, 'frontend')
const python = join(
  backend,
  '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
)

if (process.argv.includes('--test')) {
  for (const [command, args, cwd] of [
    [python, ['-m', 'pytest', '-q', 'tests'], backend],
    [process.execPath, ['node_modules/vitest/vitest.mjs', 'run'], frontend],
  ]) {
    const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
    if (result.error) console.error(result.error.message)
    if (result.status !== 0) process.exitCode = 1
  }
} else {
  const envFile = join(backend, '.env')
  if (!existsSync(envFile)) {
    const sample = readFileSync(join(root, '.env.example'), 'utf8')
    const env = sample.replace(
      /^JWT_SECRET_KEY=.*$/m,
      'JWT_SECRET_KEY=' + randomBytes(48).toString('hex'),
    )
    writeFileSync(envFile, env, { flag: 'wx', mode: 0o600 })
  }
  const clientFile = join(frontend, '.env')
  if (!existsSync(clientFile)) {
    writeFileSync(clientFile, readFileSync(clientFile + '.example'), { flag: 'wx' })
  }
  if (!existsSync(join(frontend, 'node_modules/vite/bin/vite.js'))) {
    console.error('Install dependencies first with npm ci --prefix frontend.')
    process.exit(1)
  }

  let closing = false
  let api
  function startApi() {
    if (!existsSync(python)) {
      console.warn('Install the Python environment following README.md to start Flask.')
      return
    }
    const child = spawn(python, ['-u', 'run.py'], { cwd: backend, stdio: 'inherit' })
    api = child
    child.on('error', (err) => console.error('Flask could not start.', err.message))
    child.on('exit', () => {
      if (api === child && !closing)
        console.warn('Flask stopped. Check the API configuration above.')
    })
  }

  const web = spawn(process.execPath, ['node_modules/vite/bin/vite.js'], {
    cwd: frontend,
    stdio: 'inherit',
  })
  startApi()
  let restart
  // Watch the folder as editors may replace the .env file during save.
  const watcher = watch(backend, (_, name) => {
    if (name !== '.env' || closing) return
    clearTimeout(restart)
    restart = setTimeout(() => {
      if (!existsSync(envFile)) return
      const previous = api
      api = undefined
      if (previous && previous.exitCode === null && previous.signalCode === null) {
        previous.once('exit', () => {
          if (!closing) startApi()
        })
        previous.kill()
      } else startApi()
    }, 600)
  })

  function shutdown(code = 0) {
    if (closing) return
    closing = true
    clearTimeout(restart)
    watcher.close()
    api?.kill()
    web.kill()
    process.exitCode = code
  }
  web.once('exit', (code) => shutdown(code ?? 0))
  process.once('SIGINT', () => shutdown())
  process.once('SIGTERM', () => shutdown())
}

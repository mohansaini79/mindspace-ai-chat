// Local requests use the Vite proxy. Deployments point to the HTTPS Flask origin.
const base = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export async function request(path, { token, body, method = 'GET', signal } = {}) {
  const timeout = AbortSignal.timeout(
    path.endsWith('/messages') || path.endsWith('/regenerate')
      ? 105000
      : path === '/api/bootstrap'
        ? 90000
        : 20000,
  )
  let response
  try {
    response = await fetch(base + path, {
      method,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      cache: 'no-store',
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    if (timeout.aborted)
      throw new Error('The request timed out. Check your history before trying again.')
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = new Error(data?.error?.message || 'The server is unavailable. Please try again.')
    error.status = response.status
    throw error
  }
  return data
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  })
  if (!res.ok) {
    let detail = 'Anfrage fehlgeschlagen'
    try {
      const body = await res.json()
      detail = body.detail ?? detail
      if (Array.isArray(detail)) {
        detail = detail.map((d: { msg?: string }) => d.msg).join(', ')
      }
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, String(detail))
  }
  if (res.status === 204) {
    return undefined as T
  }
  return res.json() as Promise<T>
}

async function uploadRequest<T>(path: string, form: FormData): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'include',
    body: form,
  })
  if (!res.ok) {
    let detail = 'Anfrage fehlgeschlagen'
    try {
      const body = await res.json()
      detail = body.detail ?? detail
      if (Array.isArray(detail)) {
        detail = detail.map((d: { msg?: string }) => d.msg).join(', ')
      }
    } catch {
      /* ignore */
    }
    throw new ApiError(res.status, String(detail))
  }
  return res.json() as Promise<T>
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'DELETE',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  upload: <T>(path: string, form: FormData) => uploadRequest<T>(path, form),
}

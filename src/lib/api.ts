// Session token held strictly in JS memory (never localStorage or sessionStorage)
let memoryToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;
const configuredApiBaseUrl = import.meta.env?.VITE_API_BASE_URL || '';

export function resolveApiUrl(path: string, baseUrl = configuredApiBaseUrl): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const normalizedBaseUrl = baseUrl.trim().replace(/\/+$/, '');
  return `${normalizedBaseUrl}${normalizedPath}`;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setOnUnauthorized(cb: (() => void) | null): void {
  onUnauthorizedHandler = cb;
}

export class ApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown>;

  constructor(message: string, status: number, code: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(path), { ...init, headers });
  } catch {
    throw new ApiError('Network connection unavailable. Please check your connection and retry.', 0, 'NETWORK_ERROR');
  }

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    if (res.status === 401 && onUnauthorizedHandler && !path.includes('/auth/login')) {
      onUnauthorizedHandler();
    }
    const msg = typeof parsed.error === 'string' ? parsed.error : `Request failed (${res.status})`;
    const code = typeof parsed.code === 'string' ? parsed.code : 'API_ERROR';
    throw new ApiError(msg, res.status, code, parsed);
  }

  return parsed as T;
}

export async function downloadAuthenticatedPdf(path: string, filename: string): Promise<void> {
  const headers = new Headers();
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const res = await fetch(resolveApiUrl(path), { headers });
  if (!res.ok) {
    let msg = 'Document download failed. Please retry.';
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) msg = err.error;
    } catch {
      // keep fallback
    }
    throw new ApiError(msg, res.status, 'PDF_ERROR');
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

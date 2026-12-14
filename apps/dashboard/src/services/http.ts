import { API_BASE_URL, AUTH_REFRESH_PATH, auth } from '@/najm.auth';
import { AuthError } from 'najm-auth/client';
import { captureRequestHeaders, languageHeader } from '@/lib/requestHeaders';
import { measureRequest } from '@/lib/connectionQuality';
import { watchRequestTiming } from '@/lib/requestTiming';
import { httpStatusOf } from './apiError';
import { toFormData, hasFiles } from './formDataHelper';

function buildURL(path: string, params?: Record<string, any>): string {
  if (!params) return path;
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null && v !== ''
  );
  if (entries.length === 0) return path;
  const qs = new URLSearchParams(
    entries.map(([k, v]) => [k, String(v)])
  ).toString();
  return qs ? `${path}?${qs}` : path;
}

function wrap(body: any): { data: any } {
  return { data: body };
}

/**
 * The headers of a request, read once, synchronously, as it starts (see
 * `lib/requestHeaders`): the interface language, so the server answers in it,
 * and the scoped headers, which authentication endpoints do not get. The same
 * object is reused for the request's retries, so a retry keeps its headers.
 */
function headersFor(url: string): Record<string, string> | undefined {
  const headers = {
    ...languageHeader(),
    ...(url.startsWith('/auth/') ? {} : captureRequestHeaders()),
  };
  return Object.keys(headers).length ? headers : undefined;
}

/** An error that carries an HTTP status came back from the server: the connection worked. */
const reachedServer = (error: unknown) => (httpStatusOf(error) ?? 0) > 0;
/** The browser times the API's fetches. The auth client sends the sign-in renewal itself, so the log learns of it from that timing alone. */
const TIMING = { apiBase: API_BASE_URL, unlogged: [{ method: 'POST', path: AUTH_REFRESH_PATH }] } as const;
/** Times a request for the connection warning, the page warm-up and a diagnostic report (`lib/connectionQuality`). */
const measured = <T,>(method: string, url: string, send: () => Promise<T>) => {
  watchRequestTiming(TIMING);
  return measureRequest({ method, url, address: `${API_BASE_URL}${url}` }, send, reachedServer, httpStatusOf);
};

let pendingAccessTokenRefresh: Promise<void> | null = null;

async function ensureAccessToken(url: string) {
  if (url.startsWith('/auth/')) return;

  const state = auth.client.getState();
  if (!state.isAuthenticated || state.accessToken) return;

  pendingAccessTokenRefresh ??= auth.client.refresh().finally(() => {
    pendingAccessTokenRefresh = null;
  });

  await pendingAccessTokenRefresh;
}

export const api = {
  async get(url: string, opts?: { params?: Record<string, any> }): Promise<{ data: any }> {
    const path = buildURL(url, opts?.params);
    const headers = headersFor(path);
    await ensureAccessToken(path);
    const result = await measured('GET', path, () => auth.api.get(path, headers ? { headers } : undefined));
    return wrap(result);
  },

  /** `timeout`, in milliseconds, for a request that takes long by nature; the others give up after the client's 30 seconds. */
  async post(url: string, data?: any, options?: { timeout?: number }): Promise<{ data: any }> {
    const headers = headersFor(url);
    await ensureAccessToken(url);
    const result = await measured('POST', url, () => auth.api.post(url, { body: data, headers, ...(options?.timeout ? { timeout: options.timeout } : {}) }));
    return wrap(result);
  },

  async put(url: string, data?: any): Promise<{ data: any }> {
    const headers = headersFor(url);
    await ensureAccessToken(url);
    const result = await measured('PUT', url, () => auth.api.put(url, { body: data, headers }));
    return wrap(result);
  },

  async patch(url: string, data?: any): Promise<{ data: any }> {
    const headers = headersFor(url);
    await ensureAccessToken(url);
    const result = await measured('PATCH', url, () => auth.api.patch(url, { body: data, headers }));
    return wrap(result);
  },

  async delete(url: string, opts?: { data?: any }): Promise<{ data: any }> {
    const headers = headersFor(url);
    await ensureAccessToken(url);
    const result = await measured('DELETE', url, () => auth.api.delete(url, { body: opts?.data, headers }));
    return wrap(result);
  },
};

async function fetchWithAuth(method: string, url: string, body?: any) {
  const scoped = headersFor(url);
  await ensureAccessToken(url);
  const token = auth.client.getAccessToken();
  const headers: Record<string, string> = { Accept: 'application/json', ...scoped };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`/api${url}`, {
    method,
    headers,
    body,
    credentials: 'include',
  });

  if (res.status === 401 && !url.startsWith('/auth/')) {
    await auth.client.refresh();
    const newToken = auth.client.getAccessToken();
    if (newToken) headers['Authorization'] = `Bearer ${newToken}`;
    const retry = await fetch(`/api${url}`, {
      method,
      headers,
      body,
      credentials: 'include',
    });
    if (!retry.ok) {
      const errBody = await retry.json().catch(() => ({}));
      throw new AuthError(retry.status, errBody.message || retry.statusText, errBody);
    }
    return { data: await retry.json() };
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new AuthError(res.status, errBody.message || res.statusText, errBody);
  }
  return { data: await res.json() };
}

/**
 * Raw bytes from the API, signed in as `api` is. Only the diagnostic download
 * test uses it: it times the transfer itself, so nothing parses or caches it.
 */
export async function fetchBytes(url: string): Promise<ArrayBuffer> {
  await ensureAccessToken(url);
  const send = () => {
    const token = auth.client.getAccessToken();
    return fetch(`/api${url}`, {
      headers: { ...headersFor(url), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      credentials: 'include',
      cache: 'no-store',
    });
  };
  let res = await send();
  if (res.status === 401) {
    await auth.client.refresh();
    res = await send();
  }
  if (!res.ok) throw new AuthError(res.status, res.statusText, {});
  return res.arrayBuffer();
}

async function formRequest(method: 'post' | 'put', endpoint: string, data: any) {
  if (hasFiles(data)) {
    const formData = toFormData(data);
    return fetchWithAuth(method, endpoint, formData);
  }
  return api[method](endpoint, data);
}

export const formApi = {
  post: (endpoint: string, data: any) => formRequest('post', endpoint, data),
  put: (endpoint: string, data: any) => formRequest('put', endpoint, data),
};

/**
 * A request that sends or receives a file rather than JSON. The caller reads
 * the returned Response; a refusal throws like the JSON helpers do.
 */
export async function fileRequest(method: 'GET' | 'POST', url: string, body?: Blob) {
  const scoped = headersFor(url);
  await ensureAccessToken(url);
  const send = () => {
    const token = auth.client.getAccessToken();
    const headers: Record<string, string> = { ...scoped };
    if (body) headers['Content-Type'] = body.type || 'application/octet-stream';
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(`/api${url}`, { method, headers, body, credentials: 'include' });
  };
  let response = await send();
  if (response.status === 401) {
    await auth.client.refresh();
    response = await send();
  }
  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new AuthError(response.status, errBody.message || response.statusText, errBody);
  }
  return response;
}

/**
 * Posts a file and reports the bytes sent, which fetch cannot do. Answers and
 * refuses like `fileRequest`, and resolves to the parsed JSON reply. `headers`
 * are sent with it (the restore's password).
 */
export async function fileUpload(
  url: string,
  body: Blob,
  onProgress: (sent: { loaded: number; total: number }) => void,
  headers: Record<string, string> = {},
) {
  const scoped = headersFor(url);
  await ensureAccessToken(url);
  const send = () => new Promise<{ status: number; statusText: string; text: string }>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `/api${url}`);
    for (const [name, value] of Object.entries({ ...scoped, ...headers })) request.setRequestHeader(name, value);
    request.setRequestHeader('Content-Type', body.type || 'application/octet-stream');
    const token = auth.client.getAccessToken();
    if (token) request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress({ loaded: event.loaded, total: event.total });
    };
    request.onload = () => resolve({ status: request.status, statusText: request.statusText, text: request.responseText });
    request.onerror = () => reject(new TypeError('Network request failed'));
    request.send(body);
  });
  let response = await send();
  if (response.status === 401) {
    await auth.client.refresh();
    response = await send();
  }
  const parsed = (() => { try { return JSON.parse(response.text); } catch { return {}; } })();
  if (response.status < 200 || response.status >= 300) {
    throw new AuthError(response.status, parsed.message || response.statusText, parsed);
  }
  return parsed;
}

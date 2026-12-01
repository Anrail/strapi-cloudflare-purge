export interface HttpDeps {
  fetch: typeof fetch;
  timeoutMs: number;
}

/** One outgoing request of a run. `target` is a URL or a scope label, never a secret. */
export interface StepResult {
  name: 'pre-purge' | 'cloudflare';
  target: string;
  ok: boolean;
  retryable: boolean;
  status: number | null;
  ms: number;
  error: string | null;
  retryAfterMs: number | null;
}

export interface CloudflareTarget {
  apiBaseUrl: string;
  zoneId: string;
  apiToken: string;
}

const isRetryable = (status: number) => status === 408 || status === 429 || status >= 500;

const retryAfterMs = (response: Response): number | null => {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
};

const send = async (
  deps: HttpDeps,
  name: StepResult['name'],
  target: string,
  url: string,
  init: RequestInit,
  bodyError: (text: string) => string | null
): Promise<StepResult> => {
  const started = Date.now();
  try {
    const response = await deps.fetch(url, { ...init, signal: AbortSignal.timeout(deps.timeoutMs) });
    const problem = bodyError(await response.text());
    const ok = response.ok && problem === null;
    return {
      name,
      target,
      ok,
      retryable: !ok && isRetryable(response.status),
      status: response.status,
      ms: Date.now() - started,
      error: ok ? null : (problem ?? `HTTP ${response.status}`),
      retryAfterMs: retryAfterMs(response),
    };
  } catch (err) {
    const error = err as Error;
    return {
      name,
      target,
      ok: false,
      retryable: true,
      status: null,
      ms: Date.now() - started,
      error: error.name === 'TimeoutError' ? `timeout after ${deps.timeoutMs} ms` : error.message,
      retryAfterMs: null,
    };
  }
};

/** Ask a frontend to drop its own cache. Any 2xx counts; the body is ignored. */
export const prePurge = (deps: HttpDeps, url: string, token: string | null): Promise<StepResult> =>
  send(
    deps,
    'pre-purge',
    url,
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: '{}',
    },
    () => null
  );

const cloudflareError = (text: string): string | null => {
  let body: { success?: unknown; errors?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return 'response is not JSON';
  }
  if (body?.success === true) return null;
  const errors = Array.isArray(body?.errors)
    ? body.errors.map((e: { code?: unknown; message?: unknown }) => `${e?.code}: ${e?.message}`).join('; ')
    : '';
  return errors || 'Cloudflare answered success: false';
};

/** POST /zones/{zone}/purge_cache. A 2xx with `success: true` only means "accepted". */
export const cloudflarePurge = (
  deps: HttpDeps,
  cloudflare: CloudflareTarget,
  body: Record<string, unknown>,
  target: string
): Promise<StepResult> =>
  send(
    deps,
    'cloudflare',
    target,
    `${cloudflare.apiBaseUrl}/zones/${cloudflare.zoneId}/purge_cache`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cloudflare.apiToken}` },
      body: JSON.stringify(body),
    },
    cloudflareError
  );

export type Me = { id: string; display_name: string; role: 'fan' | 'creator' | 'brand' | 'admin'; is_member: boolean } | null;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Request failed');
  return data as T;
}

export const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'closed';
  const h = Math.floor(ms / 3600_000);
  const d = Math.floor(h / 24);
  return d >= 1 ? `${d}d ${h % 24}h left` : `${h}h ${Math.floor((ms % 3600_000) / 60000)}m left`;
}

// Server komponentlar → NestJS (ichki URL). Brauzer uchun lib/api.ts (/api/v1 rewrite).
const BASE = process.env.API_INTERNAL_URL ?? 'http://localhost:4000';

export class ServerApiError extends Error {
  constructor(public readonly status: number, path: string) { super(`API ${status} ${path}`); }
}

/** GET; ISR: revalidate soniyada (default 5 daq, ochiq katalog). */
export async function sapi<T>(path: string, revalidate: number | false = 300): Promise<T> {
  const res = await fetch(`${BASE}/v1${path}`, { next: { revalidate } });
  if (!res.ok) throw new ServerApiError(res.status, path);
  return res.json() as Promise<T>;
}

/** 404 → null (sahifa `notFound()` chaqiradi). */
export async function sapiOrNull<T>(path: string, revalidate: number | false = 300): Promise<T | null> {
  try { return await sapi<T>(path, revalidate); }
  catch (e) { if (e instanceof ServerApiError && e.status === 404) return null; throw e; }
}

/** Ochiq POST (masalan /quote): kesh sahifa darajasidagi revalidate bilan. */
export async function spost<T>(path: string, body: unknown, revalidate: number | false = 300): Promise<T> {
  const res = await fetch(`${BASE}/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), next: { revalidate } });
  if (!res.ok) throw new ServerApiError(res.status, path);
  return res.json() as Promise<T>;
}

/** { a: '1', b: undefined } → "?a=1" */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

/*
 * Terminal ma'lumoti odamga qarab farq qiladi (egasi qarori 2026-11-29: terminallar alohida obuna
 * bilan, sayt ham yopiq). Shuning uchun bu so'rovlar foydalanuvchi cookie'sini API ga uzatadi va
 * keshlanmaydi: ISR keshi bitta obunachining to'liq javobini hammaga tarqatib yuborardi.
 * Sahifa shu bilan dinamik bo'ladi (cookies()).
 */
async function userFetch(path: string, init: RequestInit = {}) {
  const { cookies } = await import('next/headers');
  const cookie = (await cookies()).toString();
  return fetch(`${BASE}/v1${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...(cookie ? { cookie } : {}) }, cache: 'no-store' });
}

/** Obunasiz odamga terminal kartasi o'rniga: devor shu narxni ko'rsatadi. */
export type TerminalLocked = { locked: true; priceSom: number | null };
export const isLocked = (x: unknown): x is TerminalLocked => !!x && typeof x === 'object' && (x as { locked?: unknown }).locked === true && !('slug' in x);

/** GET, foydalanuvchi nomidan (cookie bilan, keshsiz). */
export async function uapi<T>(path: string): Promise<T> {
  const res = await userFetch(path);
  if (!res.ok) throw new ServerApiError(res.status, path);
  return res.json() as Promise<T>;
}

/** 404 → null, 402 (terminal obunasi kerak) → TerminalLocked. */
export async function uapiOrLocked<T>(path: string): Promise<T | TerminalLocked | null> {
  const res = await userFetch(path);
  if (res.status === 404) return null;
  if (res.status === 402) {
    const b = (await res.json().catch(() => null)) as { priceSom?: number } | null;
    return { locked: true, priceSom: b?.priceSom ?? null };
  }
  if (!res.ok) throw new ServerApiError(res.status, path);
  return res.json() as Promise<T>;
}

/** POST, foydalanuvchi nomidan (masalan /quote: obunasizga taklifdagi terminal qulflangan). */
export async function upost<T>(path: string, body: unknown): Promise<T> {
  const res = await userFetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new ServerApiError(res.status, path);
  return res.json() as Promise<T>;
}

/** 404 → null, foydalanuvchi nomidan (kompaniya sahifasidagi terminallar obunasizga qulflangan). */
export async function uapiOrNull<T>(path: string): Promise<T | null> {
  const r = await uapiOrLocked<T>(path);
  return r && !isLocked(r) ? r : null;
}

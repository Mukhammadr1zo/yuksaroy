'use client';
/**
 * Vagon qidiruvi devori (egasi 2026-12-08): botga ulanmagan yoki kanalga obuna bo'lmagan qidira olmaydi.
 *
 * Asosiy qulf serverda (POST /wagon/search -> 403 TG_LINK_REQUIRED / CHANNEL_REQUIRED): sayt, Mini App va bot
 * shu yerdan o'tadi. Bu ekran faqat odamga nima qilishni oldindan ko'rsatadi: holat GET /channel/check dan,
 * qidiruv javobidagi 403 ham shu ekranni ochadi. Ikki qadam: 1) botga ulanish, 2) kanalga obuna; keyin "Tekshirish".
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowClockwiseIcon, CheckCircleIcon, LockSimpleIcon, TelegramLogoIcon } from '@phosphor-icons/react';
import { ApiError, api } from '@/lib/api';

const BOT = process.env.NEXT_PUBLIC_BOT_USERNAME ?? 'yuksaroy_bot';
const CHANNEL_URL = 'https://t.me/yuksaroy_uzbekistan';
export const GATE_CODES = ['TG_LINK_REQUIRED', 'CHANNEL_REQUIRED'] as const;
type Check = { required: boolean; linked?: boolean; ok: boolean; unverified?: boolean; url?: string | null };
export type Gate = { linked: boolean; member: boolean; url: string };

/** Qidiruv xatosi devor xatosimi: 403 va ma'lum kod. */
export function gateOf(e: unknown): 'link' | 'channel' | null {
  if (!(e instanceof ApiError) || e.status !== 403) return null;
  const c = e.body?.code;
  return c === 'TG_LINK_REQUIRED' ? 'link' : c === 'CHANNEL_REQUIRED' ? 'channel' : null;
}

/**
 * Devor holati. active=false (mehmon) bo'lsa so'ralmaydi. Tekshiruv yiqilsa to'smaydi:
 * server baribir qidiruvda tekshiradi va kerak bo'lsa 403 qaytaradi.
 */
export function useWagonGate(active: boolean) {
  const [gate, setGate] = useState<Gate | null>(null);
  const [url, setUrl] = useState(CHANNEL_URL);
  const check = useCallback(async (): Promise<Gate | null> => {
    try {
      const c = await api<Check>('/channel/check');
      const u = c.url ?? CHANNEL_URL;
      setUrl(u);
      // linked yo'q bo'lsa eski API: faqat kanal holati
      const linked = c.linked !== false;
      const member = !c.required || (linked && c.ok);
      const g = c.required && (!linked || !member) ? { linked, member, url: u } : null;
      setGate(g);
      return g;
    } catch { setGate(null); return null; }
  }, []);
  useEffect(() => { if (active) void check(); }, [active, check]);
  /** Qidiruv 403 qaytarsa: ekran darhol ochiladi */
  const hit = useCallback((k: 'link' | 'channel') => setGate({ linked: k !== 'link', member: false, url }), [url]);
  return { gate, check, hit };
}

/** Ikki qadamli ekran. open: havolani ochish (Mini App'da Telegram ichida, saytda yangi oynada). */
export function WagonGate({ gate, check, open, card }: {
  gate: Gate; check: () => Promise<Gate | null>; open: (url: string) => void; card: string;
}) {
  const t = useTranslations('wagonGate');
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState(false);
  const botUrl = `https://t.me/${BOT}?start=link`;

  async function verify() {
    setBusy(true); setMiss(false);
    const g = await check();
    setBusy(false);
    if (g) setMiss(true);
  }

  const step = (n: number, done: boolean, title: string, hint: string, cta: string, url: string, current: boolean) => (
    <li className={`rounded-2xl border p-3 ${done ? 'border-teal/40 bg-teal-soft/50' : current ? 'border-teal bg-white' : 'border-line bg-white'}`}>
      <div className="flex items-start gap-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${done ? 'bg-teal text-white' : current ? 'border-2 border-teal text-teal-ink' : 'border border-line text-muted'}`}>
          {done ? <CheckCircleIcon size={20} weight="fill" aria-label={t('done')} /> : n}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-[15px] font-bold leading-snug ${done ? 'text-muted' : ''}`}>{title}</span>
          <span className="block text-xs leading-snug text-muted">{hint}</span>
        </span>
      </div>
      {/* Tugma faqat navbatdagi qadamda: ikkinchisi birinchisi bajarilgach ochiladi */}
      {!done && current ? (
        <button type="button" onClick={() => open(url)}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#229ED9] px-4 text-sm font-semibold text-white active:scale-[0.98]">
          <TelegramLogoIcon size={18} weight="fill" aria-hidden="true" />{cta}
        </button>
      ) : null}
    </li>
  );

  return (
    <section aria-labelledby="wagon-gate-h" className={`${card} p-5`}>
      <div className="flex items-center gap-2">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy text-white"><LockSimpleIcon size={20} weight="bold" aria-hidden="true" /></span>
        <h2 id="wagon-gate-h" className="text-lg font-bold leading-tight">{t('title')}</h2>
      </div>
      <p className="mt-2 text-sm text-muted">{t('lead')}</p>
      <ol className="mt-4 grid gap-2">
        {step(1, gate.linked, t('bot'), t('botHint'), t('botCta'), botUrl, !gate.linked)}
        {step(2, gate.linked && gate.member, t('channel'), t('channelHint'), t('channelCta'), gate.url, gate.linked)}
      </ol>
      {miss ? <p role="alert" className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-xs font-semibold text-amber-ink">{gate.linked ? t('missChannel') : t('missBot')}</p> : null}
      <button type="button" onClick={verify} disabled={busy}
        className="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 text-sm font-semibold text-white active:scale-[0.98] disabled:opacity-60">
        <ArrowClockwiseIcon size={18} weight="bold" className={busy ? 'animate-spin' : ''} aria-hidden="true" />{busy ? t('checking') : t('check')}
      </button>
    </section>
  );
}

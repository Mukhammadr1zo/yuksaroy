'use client';
/**
 * Terminal obunasi devori (egasi qarori 2026-11-29): tushirish, yuklash, saqlash va bojxona ombori
 * terminallari ro'yxati va kartasi Mini App'da faqat TERMINAL obunachisiga ko'rinadi.
 *
 * Ma'lumot serverda ham yopiq: ro'yxat va karta /paid/terminals dan keladi, obunasizga 402.
 * Bu fayl faqat "kim ko'radi" degan savolga javob beradi va devorni chizadi: narx tarifdan
 * (/subscription/me), sinov taklifi bo'lsa u ham ko'rsatiladi.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckIcon, LockSimpleIcon } from '@phosphor-icons/react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { som } from '@/lib/format';
import { haptic } from './TgProvider';
import { BTN, CARD } from './bits';

export type TerminalAccess = { on: boolean; priceSom: number | null; trialDays: number | null };
type SubMe = { active: boolean; plans?: { grant: string; active: boolean; pricePerMonthSom: number | null }[]; trial?: { days: number; available: boolean } };

/**
 * Bir sahifa ochilishida bitta so'rov: bosh sahifa, qidiruv va xarita bir vaqtda so'rasa ham.
 * Qisqa kesh (20 s): obuna sotib olib qaytgan odam eski "yopiq" holatni uzoq ko'rmasin.
 */
let cache: { at: number; p: Promise<TerminalAccess> } | null = null;
export function terminalAccess(): Promise<TerminalAccess> {
  if (cache && Date.now() - cache.at < 20_000) return cache.p;
  const p = api<SubMe>('/subscription/me').then((m) => {
    const plan = m.plans?.find((x) => x.grant === 'TERMINAL');
    return { on: !!plan?.active, priceSom: plan?.pricePerMonthSom ?? null, trialDays: !m.active && m.trial?.available ? m.trial.days : null };
  });
  // Xato keshda qolmasin: keyingi sahifa qayta so'raydi
  p.catch(() => { cache = null; });
  cache = { at: Date.now(), p };
  return p;
}

/** null = hali bilinmaydi. So'rov yiqilsa yopiq deb olinadi: server baribir 402 qaytaradi. */
export function useTerminalAccess(): TerminalAccess | null {
  const [a, setA] = useState<TerminalAccess | null>(null);
  useEffect(() => {
    let live = true;
    terminalAccess().then((x) => { if (live) setA(x); }).catch(() => { if (live) setA({ on: false, priceSom: null, trialDays: null }); });
    return () => { live = false; };
  }, []);
  return a;
}

/** Devor: nima ochiladi, narx, sinov va "Obuna bo'lish". */
export function TerminalPaywall({ priceSom, trialDays }: { priceSom: number | null; trialDays: number | null }) {
  const t = useTranslations('tg.paywall');
  const locale = useLocale();
  return (
    <section data-terminal-paywall className={`${CARD} mt-3 p-5`}>
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-teal-soft text-teal-ink"><LockSimpleIcon size={22} weight="duotone" aria-hidden="true" /></span>
      <h2 className="font-display mt-3 text-lg font-bold">{t('title')}</h2>
      <p className="mt-1 text-sm text-muted">{t('lead')}</p>
      <ul className="mt-3 space-y-1.5 text-sm">
        {(['f1', 'f2', 'f3'] as const).map((k) => (
          <li key={k} className="flex gap-2"><CheckIcon size={16} weight="bold" className="mt-0.5 shrink-0 text-teal" aria-hidden="true" />{t(k)}</li>
        ))}
      </ul>
      {priceSom ? <p className="mt-4 font-mono text-lg font-bold tabular-nums text-navy">{t('price', { price: som(priceSom * 100, locale) })}</p> : null}
      {trialDays ? <p className="mt-1 text-sm font-semibold text-teal-ink">{t('trial', { days: trialDays })}</p> : null}
      <Link href="/tg/subscription?plan=terminal" onClick={() => haptic()} className={`${BTN} mt-4`}>{t('cta')}</Link>
    </section>
  );
}

/** Obunachiga bolalar, obunasizga devor; tekshiruv paytida qisqa matn (ro'yxat chaqnab ketmasin). */
export function TerminalGate({ children }: { children: ReactNode }) {
  const t = useTranslations('tg.paywall');
  const a = useTerminalAccess();
  if (!a) return <p className="mt-3 text-sm text-muted" aria-live="polite">{t('checking')}</p>;
  return a.on ? <>{children}</> : <TerminalPaywall priceSom={a.priceSom} trialDays={a.trialDays} />;
}

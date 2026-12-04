/**
 * Saytdagi terminal qulfi (egasi qarori 2026-11-29, B varianti): terminal nomi, joyi va bron faqat
 * terminal obunachisiga. Server qulflangan karta (`locked`) yoki 402 beradi, bu yerda faqat chiziladi.
 *
 * Uch ko'rinish: `page` (terminal sahifasi o'rnida), `booking` (bron sahifasi), `banner` (ro'yxat ustida).
 * Narx tarifdan (/subscription/price); berilmasa o'sha yerdan olinadi.
 */
import { getLocale, getTranslations } from 'next-intl/server';
import { CheckIcon, LockSimpleIcon } from '@phosphor-icons/react/dist/ssr';
import { Link } from '@/i18n/navigation';
import { pricePer, som } from '@/lib/format';
import { subscriptionPrice } from '@/lib/subscription-price';
import type { TerminalCard as T } from '@/lib/types';

export const SUB_HREF = '/dashboard/subscription?plan=terminal';
const CTA = 'inline-flex min-h-11 items-center justify-center rounded-full bg-teal px-6 font-semibold text-white transition hover:bg-teal-ink active:scale-[0.98]';

/** Terminal tarifining oylik narxi (so'm); tarif sotuvda bo'lmasa null. */
export async function terminalPriceSom(): Promise<number | null> {
  const p = await subscriptionPrice();
  return p.plans.find((x) => x.grants.length === 1 && x.grants[0] === 'TERMINAL')?.priceMonthSom
    ?? p.plans.find((x) => x.grants.includes('TERMINAL'))?.priceMonthSom ?? null;
}

export async function TerminalLockPanel({ variant, priceSom }: { variant: 'page' | 'booking' | 'banner'; priceSom?: number | null }) {
  const [t, locale] = await Promise.all([getTranslations('subscription.terminalLock'), getLocale()]);
  const price = priceSom ?? (await terminalPriceSom());
  const priceText = price ? som(price * 100, locale) : null;
  if (variant === 'banner') {
    return (
      <div data-terminal-lock="banner" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-teal/40 bg-teal-soft px-4 py-3">
        <p className="flex min-w-0 items-center gap-2 text-sm text-ink"><LockSimpleIcon size={18} weight="duotone" className="shrink-0 text-teal-ink" aria-hidden="true" />{priceText ? t('banner', { price: priceText }) : t('cardHint')}</p>
        <Link href={SUB_HREF} className={CTA}>{t('cta')}</Link>
      </div>
    );
  }
  return (
    <section data-terminal-lock={variant} className="mx-auto max-w-xl rounded-card border border-line bg-white p-6 sm:p-8">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-teal-soft text-teal-ink"><LockSimpleIcon size={24} weight="duotone" aria-hidden="true" /></span>
      <h1 className="font-display mt-4 text-2xl font-bold">{variant === 'booking' ? t('bookingTitle') : t('pageTitle')}</h1>
      <p className="mt-2 text-muted">{variant === 'booking' ? t('bookingLead') : t('pageLead')}</p>
      <ul className="mt-4 space-y-2 text-sm">
        {(['f1', 'f2', 'f3'] as const).map((k) => <li key={k} className="flex gap-2"><CheckIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-teal" aria-hidden="true" />{t(k)}</li>)}
      </ul>
      {priceText ? <p className="mt-5 font-mono text-xl font-bold tabular-nums text-navy">{t('price', { price: priceText })}</p> : null}
      <div className="mt-5 flex flex-wrap gap-3">
        <Link href={SUB_HREF} className={CTA}>{t('cta')}</Link>
        <Link href="/terminals" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 font-semibold text-ink hover:border-teal">{t('toList')}</Link>
      </div>
    </section>
  );
}

/** Ro'yxatdagi qulflangan karta: turi, viloyati, xizmatlari, narxi, bugungi bo'sh joy; nomi o'rnida qulf. */
export async function LockedTerminalCard({ t }: { t: T }) {
  const [c, l, locale] = await Promise.all([getTranslations(), getTranslations('subscription.terminalLock'), getLocale()]);
  const shown = t.services.slice(0, 3);
  return (
    <Link href={SUB_HREF} data-locked-card className="flex h-full min-w-0 flex-col gap-2 rounded-card border border-dashed border-line bg-white p-4 text-ink transition hover:border-teal">
      <p className="flex items-center gap-2 font-bold text-navy"><LockSimpleIcon size={18} weight="duotone" className="shrink-0 text-teal-ink" aria-hidden="true" /><span className="truncate">{l('cardTitle')}</span></p>
      <p className="truncate text-xs text-muted">{c(`kind.${t.kind}`)}{t.regionCode && c.has(`region.${t.regionCode}`) ? ` · ${c(`region.${t.regionCode}`)}` : ''}</p>
      {shown.length ? (
        <div className="flex flex-wrap gap-1">{shown.map((s) => <span key={s} className="rounded-full border border-line px-2 py-0.5 text-[11px] text-ink/80">{c(`service.${s}`)}</span>)}</div>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-sm font-semibold tabular-nums text-navy">{t.fromPriceTiyin !== null ? c('card.price.from', { price: pricePer(t.fromPriceTiyin, 'PER_TON', locale) }) : c('card.price.onRequest')}</span>
        {t.freeToday ? <span className="text-xs font-semibold text-teal-ink">{c('card.slots.freeToday', { count: t.freeToday })}</span> : null}
      </div>
      {t.ratingAvg != null ? <span className="font-mono text-xs text-muted">{`★ ${t.ratingAvg.toFixed(1)} (${t.ratingCount})`}</span> : null}
      <span className="text-xs font-semibold text-teal-ink underline underline-offset-2">{l('cta')}</span>
    </Link>
  );
}

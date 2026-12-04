'use client';
/**
 * Qidiruvdagi terminal ro'yxati: endi serverda emas, shu yerda va FAQAT /paid/terminals dan
 * (egasi qarori 2026-11-29: terminallar alohida obuna bilan). Sahifa HTML ida terminal nomi
 * yo'q; obunasizga server 402 beradi va o'rniga devor chiziladi.
 *
 * Mantiq avvalgi server qismi bilan bir xil: so'z bilan 0 chiqsa faqat filtr bilan qayta
 * so'raladi (egasi qarori 2026-10-07), qaror satri namunasiz sanaladi, qolgani MoreRows da.
 */
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { TERMINAL_SUB_REQUIRED, type SearchLang } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { api, ApiError } from '@/lib/api';
import { pricePer } from '@/lib/format';
import type { Page, TerminalCard } from '@/lib/types';
import { Err, Skeleton, TerminalRow } from './bits';
import { MoreRows } from './MoreRows';
import { TerminalPaywall, terminalAccess } from './TerminalLock';

const PAGE = 20;
type Load = { kind: 'ok'; d: Page<TerminalCard>; used: string; fellBack: boolean } | { kind: 'wall'; priceSom: number | null; trialDays: number | null } | { kind: 'err' } | null;

export function TerminalResults({ base, q, hasFilter, lang, mapHref, cleared }: {
  /** `/terminals?...` filtrlar bilan, so'zsiz: so'z `q` alohida (qayta so'rash uchun). */
  base: string; q: string; hasFilter: boolean; lang: SearchLang; mapHref: string; cleared: string;
}) {
  const t = useTranslations('tg.search');
  const tc = useTranslations('catalog');
  const tg = useTranslations('tg.common');
  const locale = useLocale();
  const [s, setS] = useState<Load>(null);
  const path = (w: string) => `/paid${base}${w ? `&q=${encodeURIComponent(w)}` : ''}`;

  useEffect(() => {
    let live = true;
    setS(null);
    (async () => {
      try {
        const first = await api<Page<TerminalCard>>(`${path(q)}&limit=${PAGE}`);
        const fellBack = hasFilter && q !== '' && first.total === 0;
        const used = fellBack ? path('') : path(q);
        const d = fellBack ? await api<Page<TerminalCard>>(`${used}&limit=${PAGE}`) : first;
        if (live) setS({ kind: 'ok', d, used, fellBack });
      } catch (e) {
        if (!live) return;
        if (e instanceof ApiError && (e.status === 402 || e.status === 401 || e.body?.code === TERMINAL_SUB_REQUIRED)) {
          const a = await terminalAccess().catch(() => null);
          if (live) setS({ kind: 'wall', priceSom: e.body?.priceSom ?? a?.priceSom ?? null, trialDays: a?.trialDays ?? null });
        } else setS({ kind: 'err' });
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, q, hasFilter]);

  if (!s) return <div className="mt-3"><Skeleton n={4} h="h-16" /></div>;
  if (s.kind === 'wall') return <TerminalPaywall priceSom={s.priceSom} trialDays={s.trialDays} />;
  if (s.kind === 'err') return <div className="mt-3"><Err>{tg('loadFailed')}</Err></div>;

  const { d, used, fellBack } = s;
  const sum = d.summary;
  const real = d.total - (sum?.demo ?? 0);
  const decision = [
    real > 0 ? tc('decision.terminals', { count: real }) : null,
    sum?.freeToday ? tc('decision.freeToday', { count: sum.freeToday }) : null,
    sum?.cheapestTiyin != null && sum.cheapestUnit ? tc('decision.cheapest', { price: pricePer(sum.cheapestTiyin, sum.cheapestUnit, locale) }) : null,
    sum?.nearestKm != null ? tc('decision.nearest', { km: Math.round(sum.nearestKm) }) : null,
  ].filter(Boolean).join(tc('decision.separator'));
  const action = 'flex min-h-11 w-full items-center justify-center rounded-full border border-line bg-white px-5 font-semibold text-ink active:bg-sand';

  return (
    <>
      {fellBack ? <p className="mt-2 text-xs text-muted">{t('unresolved', { words: q })}</p> : null}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="font-mono text-xs text-navy tabular-nums">{decision}</p>
        <Link href={mapHref} className="-mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-semibold text-teal-ink underline decoration-dotted">{t('map')}</Link>
      </div>
      <div className="mt-1 space-y-2">
        {d.items.length === 0 ? (
          <div className="rounded-card border border-dashed border-line p-6 text-center text-sm text-muted">
            <p>{t('empty')}</p>
            <div className="mt-4 space-y-2">
              {hasFilter || q ? <Link href={cleared} className={action}>{t('clear')}</Link> : null}
              <Link href={mapHref} className={action}>{t('toMap')}</Link>
            </div>
          </div>
        ) : d.items.map((x) => <TerminalRow key={x.id} t={x} lang={lang} />)}
      </div>
      {d.total > d.items.length
        ? <MoreRows key={used} path={used} kind="terminal" lang={lang} loaded={d.items.length} total={d.total} demo={sum?.demo ?? 0} shown={d.items.filter((x) => !x.isDemo).length} />
        : null}
    </>
  );
}

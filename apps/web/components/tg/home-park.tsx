'use client';
/**
 * Mini App bosh sahifasi bloklari (qayta dizayn 2026-12-07, egasi: "UI/UX bo'yicha kuchli qilib qayta qil"):
 *  - ParkHero: ulangan operatorga yagona asosiy blok. Avval xulosa ("N ta vagonga e'tibor kerak"), keyin
 *    3 ta KPI va ustuvorlik bo'yicha 3 tagacha Nazorat toifasi (eng ko'p stansiyasi bilan), bosilsa Nazoratning o'sha toifasi.
 *  - Group / Row: qolgan hamma narsa bitta karta oilasida (o'qsiz, o'ngda faqat qiymat yoki pill).
 *  - SearchRow: operatorda boshqa vagonni qidirish ixcham qator (asosiy blok emas).
 */
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { MagnifyingGlassIcon, SealCheckIcon, WarningIcon, type Icon } from '@phosphor-icons/react';
import { fleetIssuesOf, type FleetIssue, type FleetRow } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { uzDateTime } from '@/lib/format';
import { CARD } from './bits';
import { haptic } from './TgProvider';

export type HomePark = {
  org: { id: string; name: string };
  park: { company: string; ref: number; count: number; wagons: (FleetRow & { station: string })[] };
  idleDays: number;
};

/** Ustuvorlik oqibat bo'yicha: yuk kechikadi > mijozdan pul > nosoz > harakatsiz > uzoq yo'l > bo'sh (faqat boy berilgan daromad). */
export const ISSUE_ORDER: FleetIssue[] = ['thrown', 'siding', 'faulty', 'loadedIdle', 'longTrip', 'emptyIdle'];
const SHOW = 3;

/** Toifa: soni va eng ko'p vagon turgan stansiya. */
function summarize(p: HomePark) {
  const ref = p.park.ref || Date.now();
  const by = new Map<FleetIssue, Map<string, number>>();
  let bad = 0, loaded = 0, empty = 0, inTrain = 0;
  for (const w of p.park.wagons) {
    if (w.loaded) loaded++; else empty++;
    if (w.train) inTrain++;
    const ks = fleetIssuesOf(w, ref);
    if (ks.length) bad++;
    for (const k of ks) {
      const m = by.get(k) ?? new Map<string, number>();
      m.set(w.station, (m.get(w.station) ?? 0) + 1);
      by.set(k, m);
    }
  }
  const issues = ISSUE_ORDER.filter((k) => by.has(k)).map((k) => {
    const m = by.get(k)!;
    let n = 0, top = '', topN = 0;
    for (const [s, c] of m) { n += c; if (c > topN) { top = s; topN = c; } }
    return { k, n, top, topN };
  });
  return { bad, loaded, empty, inTrain, issues };
}

export function ParkSkeleton() {
  return <div aria-busy="true" className="mt-4 h-[196px] animate-pulse rounded-[22px] bg-line/60" />;
}

export function ParkHero({ data }: { data: HomePark }) {
  const t = useTranslations('tg.home.park');
  const tf = useTranslations('fleet');
  const locale = useLocale();
  const s = useMemo(() => summarize(data), [data]);
  const shown = s.issues.slice(0, SHOW);
  const hidden = s.issues.length - shown.length;
  const buzzed = useRef(false);
  useEffect(() => {
    if (buzzed.current) return;
    buzzed.current = true;
    if (s.bad === 0) { try { window.Telegram?.WebApp.HapticFeedback?.notificationOccurred('success'); } catch { /* eski versiya */ } }
  }, [s.bad]);
  const at = data.park.ref ? uzDateTime(new Date(data.park.ref).toISOString(), locale) : null;

  return (
    <section aria-labelledby="park-h" className="tg-hero mt-4 rounded-[22px] bg-navy p-4 text-white shadow-[0_12px_28px_rgb(0_35_82/0.22)]">
      <h2 id="park-h" aria-live="polite" className="flex items-center gap-2 text-[22px] font-bold leading-tight">
        {s.bad === 0 ? <><SealCheckIcon size={24} weight="fill" className="shrink-0 text-teal-lit" aria-hidden="true" />{t('ok')}</> : t('head', { n: s.bad })}
      </h2>
      <p className="mt-1 text-xs text-white/75">{at ? t('sub', { total: data.park.count, at }) : t('subNoTime', { total: data.park.count })}</p>

      <dl className="mt-3 grid grid-cols-3 divide-x divide-white/15 text-center">
        {([['loaded', s.loaded], ['empty', s.empty], ['inTrain', s.inTrain]] as const).map(([k, v]) => (
          <div key={k} className="flex flex-col-reverse px-1">
            <dt className="text-[11px] text-white/70">{tf(`kpi.${k}`)}</dt>
            <dd className="font-mono text-lg font-bold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>

      {shown.length ? (
        <ul className="mt-3 space-y-2">
          {shown.map((i) => {
            const title = tf(`issue.${i.k}.title`);
            const where = i.top ? t('top', { station: i.top, n: i.topN }) : '';
            return (
              <li key={i.k}>
                <Link href={`/tg/fleet?issue=${i.k}`} onClick={() => haptic()} aria-label={`${title}: ${i.n}. ${where}`}
                  className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-white/[0.08] px-3 py-2 active:bg-white/15">
                  <WarningIcon size={18} weight="duotone" className="shrink-0 text-amber-lit" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold">{title}</span>
                    {where ? <span className="block truncate text-xs text-white/70">{where}</span> : null}
                  </span>
                  <span className="ml-auto font-mono text-xl font-bold tabular-nums text-amber-lit">{i.n}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      <Link href="/tg/fleet" onClick={() => haptic()} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-teal-lit">
        {hidden > 0 ? t('more', { n: hidden }) : t('open')}
      </Link>
    </section>
  );
}

/** Bitta karta oilasi: guruh ichida qatorlar chiziq bilan ajraladi. */
export function Group({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`${CARD} mt-3 divide-y divide-line overflow-hidden ${className}`}>{children}</div>;
}

type RowProps = {
  icon: Icon; title: string; hint?: string; value?: ReactNode; pill?: string;
  chip?: string; iconWeight?: 'duotone' | 'fill';
  href?: string; onClick?: (e: React.MouseEvent) => void; strong?: boolean;
};
/** Qator: butunlay bosiladi, chapda ikonka, o'ngda faqat qiymat yoki pill (o'q yo'q). */
export function Row({ icon: I, title, hint, value, pill, chip = 'bg-teal-soft text-teal-ink', iconWeight = 'duotone', href, onClick, strong }: RowProps) {
  const body = (
    <>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${chip}`}><I size={20} weight={iconWeight} aria-hidden="true" /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold leading-snug">{title}</span>
        {hint ? <span className="block text-xs leading-snug text-muted">{hint}</span> : null}
      </span>
      {value !== undefined && value !== null ? <span className="shrink-0 font-mono text-sm font-bold tabular-nums">{value}</span> : null}
      {pill ? <span className="shrink-0 rounded-full bg-teal-soft px-2 py-0.5 text-[11px] font-semibold text-teal-ink">{pill}</span> : null}
    </>
  );
  const cls = 'flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-sand';
  const tap = (e: React.MouseEvent) => { haptic(strong ? 'medium' : 'light'); onClick?.(e); };
  return href ? <Link href={href} onClick={tap} className={cls}>{body}</Link> : <button type="button" onClick={tap} className={cls}>{body}</button>;
}

/** Operatorda boshqa vagonni qidirish: ixcham oq qator. Mantiq (tekshiruv, yo'naltirish) bosh sahifada. */
export function SearchRow({ value, onChange, onBlur, onSubmit, wrong, placeholder, label, hint, error }: {
  value: string; onChange: (v: string) => void; onBlur: () => void; onSubmit: (e: React.FormEvent) => void;
  wrong: boolean; placeholder: string; label: string; hint: string; error: string | null;
}) {
  return (
    <form onSubmit={onSubmit} className="mt-3">
      <div className={`${CARD} flex items-center gap-2 p-2`}>
        <label htmlFor="home-wagon" className="sr-only">{label}</label>
        <input id="home-wagon" value={value} onChange={(e) => onChange(e.target.value)} onBlur={onBlur}
          aria-invalid={wrong} aria-describedby="home-wagon-hint" inputMode="numeric" enterKeyHint="search" autoComplete="off" placeholder={placeholder}
          className={`min-h-12 min-w-0 flex-1 rounded-xl bg-sand px-3 font-mono text-base tabular-nums text-ink outline-none placeholder:font-sans placeholder:text-muted focus:ring-2 ${wrong ? 'ring-2 ring-red-400' : 'ring-teal/40'}`} />
        <button type="submit" aria-label={label} className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal text-white active:scale-[0.97]">
          <MagnifyingGlassIcon size={20} weight="bold" aria-hidden="true" />
        </button>
      </div>
      {error ? <p id="home-wagon-hint" role="alert" className="mt-2 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white">{error}</p>
        : <p id="home-wagon-hint" className="mt-1.5 px-1 text-xs text-muted">{hint}</p>}
    </form>
  );
}

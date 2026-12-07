'use client';
/**
 * «Bo'sh vagonlar» ochiq ro'yxati (2026-12-07): operator e'lonlari stansiya, rod, soni va sana bilan.
 * Telefon faqat kirgan foydalanuvchiga (bosilganda so'raladi). ?o=<id>: xabardagi havola shu e'lonni ajratadi.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { PhoneIcon, TrainSimpleIcon } from '@phosphor-icons/react';
import { RJUS, ROD_NAMES, type Rju } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api, hasSession } from '@/lib/api';
import { num, rjuLabel, uzDate } from '@/lib/format';
import { useLang } from '@/components/kabinet/bits';

type Offer = {
  id: string; station: string; rju: Rju | null; rod: string | null; count: number; readyOn: string; toText: string | null; priceSom: number | null;
  note: string | null; createdAt: string; org: { name: string; slug: string | null };
};

export function EmptyWagonsBoard() {
  const t = useTranslations('emptyWagons');
  const locale = useLocale();
  const lang = useLang();
  const [list, setList] = useState<Offer[] | 'err' | null>(null);
  const [rju, setRju] = useState<Rju | null>(null);
  const [rod, setRod] = useState<string | null>(null);
  const [hi, setHi] = useState<string | null>(null);
  const [phones, setPhones] = useState<Record<string, string | null | 'login'>>({});

  useEffect(() => {
    api<Offer[]>('/empty-wagons').then(setList).catch(() => setList('err'));
    setHi(new URLSearchParams(window.location.search).get('o'));
  }, []);
  useEffect(() => {
    if (hi && Array.isArray(list)) document.getElementById(`o-${hi}`)?.scrollIntoView({ block: 'center' });
  }, [hi, list]);

  const rods = useMemo(() => (Array.isArray(list) ? [...new Set(list.map((o) => o.rod).filter((r): r is string => !!r))] : []), [list]);
  if (list === 'err') return <p role="alert" className="text-sm text-red-700">{t('failed')}</p>;
  if (!list) return <p className="text-sm text-muted">…</p>;
  const shown = list.filter((o) => (!rju || o.rju === rju) && (!rod || o.rod === rod));

  async function phone(id: string) {
    if (!hasSession()) { setPhones((p) => ({ ...p, [id]: 'login' })); return; }
    try {
      const r = await api<{ phone: string | null }>(`/empty-wagons/${id}/contact`);
      setPhones((p) => ({ ...p, [id]: r.phone }));
    } catch (e) {
      setPhones((p) => ({ ...p, [id]: e instanceof ApiError && e.status === 401 ? 'login' : null }));
    }
  }
  const chip = (on: boolean) => `flex min-h-9 shrink-0 items-center rounded-full border px-3 text-xs font-semibold ${on ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-muted">{t('mtu')}</span>
        <button type="button" aria-pressed={!rju} onClick={() => setRju(null)} className={chip(!rju)}>{t('all')}</button>
        {RJUS.map((r) => <button key={r} type="button" aria-pressed={rju === r} onClick={() => setRju(rju === r ? null : r)} className={chip(rju === r)}>{rjuLabel(r)}</button>)}
      </div>
      {rods.length > 1 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted">{t('rod')}</span>
          <button type="button" aria-pressed={!rod} onClick={() => setRod(null)} className={chip(!rod)}>{t('all')}</button>
          {rods.map((r) => <button key={r} type="button" aria-pressed={rod === r} onClick={() => setRod(rod === r ? null : r)} className={chip(rod === r)}>{ROD_NAMES[r]?.[lang] ?? r}</button>)}
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="flex-1 text-sm text-muted">{t('count', { n: shown.length })}</p>
        <Link href="/dashboard/fleet" className="text-sm font-semibold text-teal-ink hover:underline">{t('forOps')}</Link>
      </div>

      {shown.length === 0 ? <p className="mt-4 rounded-xl bg-white p-4 text-sm text-muted">{t('none')}</p> : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {shown.map((o) => {
            const ph = phones[o.id];
            return (
              <li key={o.id} id={`o-${o.id}`} className={`flex flex-col rounded-2xl border bg-white p-4 ${hi === o.id ? 'border-teal ring-2 ring-teal/40' : 'border-line'}`}>
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-soft text-teal-ink"><TrainSimpleIcon size={22} weight="duotone" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{o.station}</p>
                    <p className="text-xs text-muted">{[o.rju ? `${rjuLabel(o.rju)} ${t('mtu')}` : '', o.toText ? `→ ${o.toText}` : ''].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-2xl font-bold leading-none tabular-nums text-navy">{o.count}</span>
                    <span className="text-[11px] text-muted">{t('wagons')}</span>
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5 text-xs">
                  <span className="rounded-full bg-sand px-2 py-0.5 font-semibold">{o.rod ? (ROD_NAMES[o.rod]?.[lang] ?? o.rod) : t('anyRod')}</span>
                  <span className="rounded-full bg-teal px-2 py-0.5 font-semibold text-white">{t('from', { d: uzDate(o.readyOn, locale) })}</span>
                  <span className="rounded-full bg-sand px-2 py-0.5">{o.priceSom ? t('price', { v: t('som', { v: num(o.priceSom, locale) }) }) : t('deal')}</span>
                </div>
                {o.note ? <p className="mt-2 line-clamp-3 text-sm text-ink/80">{o.note}</p> : null}
                <p className="mt-auto pt-3 text-xs font-semibold text-muted">{o.org.slug ? <Link href={`/k/${o.org.slug}`} className="hover:underline">{o.org.name}</Link> : o.org.name}</p>
                {ph === undefined ? (
                  <button type="button" onClick={() => void phone(o.id)} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-navy text-sm font-semibold text-white"><PhoneIcon size={16} aria-hidden="true" />{t('phone')}</button>
                ) : ph === 'login' ? (
                  <Link href={`/login?next=${encodeURIComponent(`/${locale}/empty-wagons?o=${o.id}`)}`} className="mt-2 inline-flex min-h-11 items-center justify-center rounded-full border border-navy text-sm font-semibold text-navy">{t('login')}</Link>
                ) : ph ? (
                  <a href={`tel:${ph.replace(/[^\d+]/g, '')}`} className="mt-2 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-teal font-mono text-sm font-bold text-white"><PhoneIcon size={16} aria-hidden="true" />{ph}</a>
                ) : <p className="mt-2 text-center text-xs text-muted">{t('noPhone')}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

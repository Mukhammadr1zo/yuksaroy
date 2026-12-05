'use client';
/**
 * Vagon kartasi: Ro'yxat va Oqim (manzil bosilganda) bir xil kartani ko'rsatadi.
 * full: Oqimdagi to'liq karta (egasi 2026-12-05: "manzil ustiga bosganda vagonning to'liq kartochkasi ko'rinsin"):
 * qayerdan -> qayerga bayroq bilan, hozir qayerda va MTU, yuklangan sana, yo'lda necha sutka, oxirgi operatsiya, poyezd tarkibi.
 */
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CaretDownIcon, CaretUpIcon, TrainIcon, XIcon } from '@phosphor-icons/react';
import { fleetIssuesOf, opDays, opLabelUz } from '@yuksaroy/domain';
import { api } from '@/lib/api';
import { uzDate, uzDateTime } from '@/lib/format';
import { Flag } from './Flag';

export type Wagon = {
  no: string; station: string; mtu: string; op: string; loaded: boolean; cargo: string; dest: string; from: string; loadDate: string;
  train: string; trainSize: number; idleDays: number | null; opAt: number | null; rod?: string; destCountry?: string;
};
type TrainWagon = { no: string; owner: string; company: string; country: string; loaded: boolean; cargo: string };
type Train = { ix: string; count: number; station: string; wagons: TrainWagon[] };

const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
/** Poyezd tarkibi bir marta olinadi: bir poyezddagi o'nlab vagon kartasi bitta so'rov. */
const trainCache = new Map<string, Promise<Train>>();
const loadTrain = (ix: string) => {
  let p = trainCache.get(ix);
  if (!p) {
    p = api<Train>(`/fleet/train/${encodeURIComponent(ix)}`).catch((e) => { trainCache.delete(ix); throw e; });
    trainCache.set(ix, p);
  }
  return p;
};

/** Oxirgi operatsiya o'zbekchada, vaqti va shundan beri necha sutka; nazorat belgilari. */
export function OpLine({ w, refAt }: { w: Wagon; refAt: number }) {
  const t = useTranslations('fleet');
  const locale = useLocale();
  const d = opDays(w, refAt);
  const issues = fleetIssuesOf(w, refAt);
  return (
    <>
      <p className="mt-0.5 text-xs text-muted">
        {[locale === 'uz' ? opLabelUz(w.op) : w.op, w.opAt ? uzDateTime(new Date(w.opAt).toISOString(), locale) : '', d != null && d >= 1 ? t('daysAgo', { n: Math.floor(d) }) : ''].filter(Boolean).join(' · ')}
      </p>
      {issues.length ? (
        <div className="mt-1 flex flex-wrap gap-1">
          {issues.map((k) => <span key={k} className="rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-ink">{t(`issue.${k}.short`)}</span>)}
        </div>
      ) : null}
    </>
  );
}

export function WagonCard({ w, refAt, idleDays, company, card, full, destFlag }: {
  w: Wagon; refAt: number; idleDays: number; company: string; card: string; full?: boolean; destFlag?: string;
}) {
  const t = useTranslations('fleet');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [tr, setTr] = useState<Train | 'busy' | 'err' | null>(null);
  const isIdle = !w.loaded && !w.train && (w.idleDays ?? 0) >= idleDays;
  const arrived = !!w.dest && key(w.station) === key(w.dest);
  const mine = key(company);

  function toggleTrain() {
    setOpen(!open);
    if (tr && tr !== 'err') return;
    setTr('busy');
    loadTrain(w.train).then(setTr).catch(() => setTr('err'));
  }

  const trip = w.loaded && w.loadDate ? Math.floor((refAt - Date.parse(w.loadDate)) / 86_400_000) : null;

  return (
    <li className={`${card} p-3`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm font-bold tabular-nums">{w.no}</span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${w.loaded ? 'bg-teal text-white' : 'bg-line text-ink'}`}>{t(`state.${w.loaded ? 'loaded' : 'empty'}`)}</span>
        {w.rod ? <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold">{w.rod}</span> : null}
        {full && arrived ? <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-ink">↓ {t('card.arrived')}</span> : null}
        {full && !arrived && w.train ? <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">{t('card.moving')}</span> : null}
        {isIdle ? <span className="ml-auto rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-ink">{t('idle', { n: Math.floor(w.idleDays ?? 0) })}</span> : null}
      </div>
      {full ? (
        <>
          {/* Yo'l: qayerdan -> hozir -> qayerga */}
          <ol className="mt-2.5 grid grid-cols-[auto_1fr] gap-x-2.5 text-sm">
            {[
              [t('card.from'), w.loaded ? (w.from || w.station) : w.station, 'UZ', false],
              // Egasi (2026-12-05): kartada MTU kerak emas, faqat stansiya
              [t('card.now'), w.station || '-', '', !arrived],
              [t('card.to'), w.dest || '-', destFlag ?? w.destCountry ?? '', false],
            ].filter((r, i) => i !== 1 || !arrived).map(([label, val, flag, now], i, a) => (
              <li key={String(label)} className="contents">
                <span className="relative flex w-3 justify-center">
                  <span className={`mt-1.5 h-2.5 w-2.5 rounded-full border-2 ${now ? 'border-blue-600 bg-blue-600' : 'border-navy bg-white'}`} />
                  {i < a.length - 1 ? <span className="absolute bottom-[-4px] top-4 w-px bg-line" /> : null}
                </span>
                <span className="pb-2">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</span>
                  <span className="flex items-center gap-1.5 font-semibold">{flag ? <Flag c={String(flag)} /> : null}{val}</span>
                </span>
              </li>
            ))}
          </ol>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-xl bg-sand/60 px-3 py-2 text-xs sm:grid-cols-3">
            {w.loaded && w.cargo ? <div className="col-span-2 sm:col-span-3"><dt className="text-muted">{t('card.cargo')}</dt><dd className="font-semibold">{w.cargo}</dd></div> : null}
            {w.loadDate ? <div><dt className="text-muted">{t('card.loadDate')}</dt><dd className="font-semibold">{uzDate(w.loadDate, locale)}</dd></div> : null}
            {trip != null && trip >= 0 && !arrived ? <div><dt className="text-muted">{t('card.trip')}</dt><dd className="font-semibold">{t('card.days', { n: trip })}</dd></div> : null}
            {w.train ? <div><dt className="text-muted">{t('card.train')}</dt><dd className="font-mono font-semibold">{w.train}</dd></div> : null}
          </dl>
          <div className="mt-1.5"><OpLine w={w} refAt={refAt} /></div>
        </>
      ) : (
        <>
          {/* Bo'sh vagonda spravka manzilni ko'pincha turgan stansiyasining o'zi deb yozadi: "Айритом → Айритом" shovqin */}
          <p className="mt-1 text-sm"><b>{w.station || '-'}</b>{w.dest && key(w.dest) !== key(w.station) ? <span className="text-muted"> → {w.dest}</span> : null}</p>
          <OpLine w={w} refAt={refAt} />
          {w.loaded && (w.cargo || w.from) ? (
            <p className="text-xs text-muted">{[w.cargo, w.from ? t('from', { from: w.from }) : ''].filter(Boolean).join(' · ')}</p>
          ) : null}
        </>
      )}
      {w.train ? (
        <>
          <button type="button" onClick={toggleTrain} aria-expanded={open}
            className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-sand px-3 py-2 text-left text-sm">
            <TrainIcon size={18} weight="duotone" className="shrink-0 text-teal" aria-hidden="true" />
            <span className="min-w-0 flex-1"><b>{t('train', { ix: w.train })}</b> <span className="text-muted">· {t('trainSize', { n: w.trainSize })}</span></span>
            {open ? <CaretUpIcon size={16} aria-hidden="true" /> : <CaretDownIcon size={16} aria-hidden="true" />}
          </button>
          {open ? (
            tr === 'busy' || !tr ? <p className="mt-2 text-xs text-muted">{t('trainLoading')}</p>
              : tr === 'err' ? <p className="mt-2 text-xs text-red-700">{t('trainFailed')}</p>
                : (
                  <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                    {tr.wagons.map((x) => {
                      const own = key(x.company) === mine;
                      return (
                        <li key={x.no} className={`flex items-center gap-2 px-3 py-2 text-xs ${own ? 'bg-teal-soft' : ''} ${x.no === w.no ? 'font-bold' : ''}`}>
                          <Flag c={x.country} />
                          <span className="w-[68px] shrink-0 font-mono font-semibold tabular-nums">{x.no}</span>
                          <span className="min-w-0 flex-1 truncate text-muted">{x.owner || x.company || t('ownerUnknown')}</span>
                          {own ? <span className="shrink-0 font-semibold text-teal-ink">{t('mine')}</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                )
          ) : null}
        </>
      ) : null}
    </li>
  );
}

/** Saytda jadval qatori bosilganda: o'ngdan chiquvchi panelda vagonning to'liq kartasi (telefonda butun ekran). Esc yopadi. */
export function WagonDrawer({ w, onClose, refAt, idleDays, company, title }: {
  w: Wagon; onClose: () => void; refAt: number; idleDays: number; company: string; title: string;
}) {
  const t = useTranslations('fleet');
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onClick={onClose} role="presentation">
      <aside role="dialog" aria-modal="true" aria-label={`${title} ${w.no}`} onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[480px] flex-col bg-[#F6F4EF] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line bg-white px-4 py-3">
          <p className="min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</p>
          <button type="button" autoFocus onClick={onClose} aria-label={t('close')} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-sand">
            <XIcon size={18} aria-hidden="true" />
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto p-3">
          <WagonCard w={w} refAt={refAt} idleDays={idleDays} company={company} full destFlag={w.destCountry} card="rounded-2xl border border-line bg-white" />
        </ul>
      </aside>
    </div>
  );
}

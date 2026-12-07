'use client';
/**
 * Vagon operatori (egasi 2026-12-07): uchta bo'lim bitta to'plam.
 *  - Zarar: normadan ortiq turgan vagonlar puldagi yo'qotishi (operatorning sutkalik stavkasi bilan).
 *  - Prognoz: yuklangan vagonlar qachon va qayerda bo'shaydi; shu qatordan bir bosishda e'lon.
 *  - E'lonlar: bo'sh vagon e'loni, yuk egalariga avtomatik xabar; ochiq ro'yxat /empty-wagons.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, CheckCircleIcon, MegaphoneIcon, PencilSimpleIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { DEFAULT_RATE_SOM, LOSS_NORM, ROD_NAMES, fleetLoss, uzLocalDate, type FleetRates, type Rju } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api, post } from '@/lib/api';
import { num, rjuLabel, uzDate } from '@/lib/format';
import { useLang } from '@/components/kabinet/bits';
import type { Wagon } from './WagonCard';

export type OfferDraft = { station?: string; count?: number; readyOn?: string; rod?: string | null };

const DAY = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const today = () => uzLocalDate(new Date());

function useSom() {
  const t = useTranslations('fleet.plus');
  const locale = useLocale();
  return (v: number) => t('som', { v: num(Math.round(v), locale) });
}

/* ───────────────────────── Zarar ───────────────────────── */

export function LossView({ wagons, refAt, rates, ratesSet, onRates, card, site }: {
  wagons: Wagon[]; refAt: number; rates: FleetRates; ratesSet: boolean; onRates: (r: FleetRates, set: boolean) => void; card: string; site: boolean;
}) {
  const t = useTranslations('fleet.plus');
  const lang = useLang();
  const som = useSom();
  const [edit, setEdit] = useState(false);
  const loss = useMemo(() => fleetLoss(wagons, refAt, rates), [wagons, refAt, rates]);
  const max = loss.stations[0]?.som ?? 1;

  return (
    <div>
      <div className={`grid gap-3 ${site ? 'sm:grid-cols-3' : 'grid-cols-1'}`}>
        <Tile label={t('loss.daily')} value={som(loss.daily)} hint={t('loss.dailyHint', { n: loss.wagons.length })} tone="#B45309" />
        <Tile label={t('loss.total')} value={som(loss.total)} hint={t('loss.totalHint', { d: num(loss.days) })} tone="#B91C1C" />
        <Tile label={t('loss.wagons')} value={num(loss.wagons.length)} hint={t('loss.norm', { e: LOSS_NORM.empty, l: LOSS_NORM.loaded })} tone="#002352" />
      </div>

      <div className={`${card} mt-3 flex flex-wrap items-center gap-2 p-3 text-sm`}>
        <span className="text-muted">{t('rates.lead')}</span>
        <b>{t('rates.perDay', { v: som(rates.def) })}</b>
        {Object.entries(rates.rods).map(([k, v]) => <span key={k} className="rounded-full bg-sand px-2 py-0.5 text-xs">{k}: {som(v)}</span>)}
        {!ratesSet ? <span className="rounded-full bg-amber-soft px-2 py-0.5 text-xs font-semibold text-amber-ink">{t('rates.market')}</span> : null}
        <button type="button" onClick={() => setEdit(true)} className="ml-auto inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-xs font-semibold hover:border-teal">
          <PencilSimpleIcon size={14} aria-hidden="true" />{t('rates.edit')}
        </button>
      </div>
      {edit ? <RatesForm rates={rates} rods={[...new Set(wagons.map((w) => w.rod).filter((r): r is string => !!r))]} close={() => setEdit(false)} done={(r, s) => { onRates(r, s); setEdit(false); }} /> : null}

      {loss.wagons.length === 0 ? <p className="mt-4 rounded-xl bg-teal-soft p-3 text-sm text-teal-ink">{t('loss.none')}</p> : (
        <div className={`mt-5 grid gap-4 ${site ? 'xl:grid-cols-[2fr_3fr]' : ''}`}>
          <section>
            <h3 className="text-sm font-bold">{t('loss.byStation')}</h3>
            <ul className="mt-2 space-y-1.5">
              {loss.stations.slice(0, 12).map((s) => (
                <li key={s.station} className={`${card} p-2.5`}>
                  <div className="flex items-baseline gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate font-semibold">{s.station}</span>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-red-700">{som(s.som)}</span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sand"><span className="block h-full rounded-full bg-red-600/70" style={{ width: `${Math.max(3, (s.som / max) * 100)}%` }} /></span>
                    <span className="shrink-0">{t('loss.stLine', { w: s.wagons, d: s.days })}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="text-sm font-bold">{t('loss.topWagons')}</h3>
            <div className="mt-2 overflow-x-auto rounded-2xl border border-line bg-white">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-sand/60 text-left text-xs text-muted">
                  <tr>{(['no', 'rod', 'station', 'state', 'stood', 'over', 'sum'] as const).map((c) => <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">{t(`loss.col.${c}`)}</th>)}</tr>
                </thead>
                <tbody>
                  {loss.wagons.slice(0, 40).map((w) => (
                    <tr key={w.no} className="border-t border-line">
                      <td className="px-3 py-2 font-mono font-bold tabular-nums">{w.no}</td>
                      <td className="px-3 py-2">{w.rod ? <span title={ROD_NAMES[w.rod]?.[lang] ?? w.rod} className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-xs">{w.rod}</span> : '-'}</td>
                      <td className="max-w-[180px] truncate px-3 py-2">{w.station}</td>
                      <td className="px-3 py-2 text-xs">{t(w.loaded ? 'loss.loaded' : 'loss.empty')}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{w.days}</td>
                      <td className="px-3 py-2 font-mono font-semibold tabular-nums text-amber-ink">+{w.over}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-bold tabular-nums text-red-700">{som(w.som)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {loss.wagons.length > 40 ? <p className="mt-2 text-xs text-muted">{t('loss.more', { n: loss.wagons.length - 40 })}</p> : null}
          </section>
        </div>
      )}
      <p className="mt-4 text-xs text-muted">{t('loss.how')}</p>
    </div>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: string }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-white px-4 py-3">
      <span className="absolute inset-y-0 left-0 w-1" style={{ background: tone }} />
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-1 font-mono text-2xl font-bold leading-tight tabular-nums" style={{ color: tone }}>{value}</p>
      <p className="mt-1 text-xs text-muted">{hint}</p>
    </div>
  );
}

function RatesForm({ rates, rods, close, done }: { rates: FleetRates; rods: string[]; close: () => void; done: (r: FleetRates, set: boolean) => void }) {
  const t = useTranslations('fleet.plus');
  const lang = useLang();
  const [def, setDef] = useState(String(rates.def));
  const [byRod, setByRod] = useState<Record<string, string>>(Object.fromEntries(Object.entries(rates.rods).map(([k, v]) => [k, String(v)])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const n = (s: string) => Number(s.replace(/\s/g, ''));
  async function save(reset: boolean) {
    setBusy(true); setErr(false);
    try {
      const rodsOut = Object.fromEntries(Object.entries(byRod).filter(([, v]) => v.trim() !== '').map(([k, v]) => [k, n(v)]));
      const r = await api<{ rates: FleetRates; ratesSet: boolean }>('/fleet/rates', { method: 'PUT', body: JSON.stringify({ rates: reset ? null : { def: n(def), rods: rodsOut } }) });
      done(r.rates, r.ratesSet);
    } catch { setErr(true); } finally { setBusy(false); }
  }
  const input = 'min-h-10 w-36 rounded-xl border border-line bg-white px-3 text-right font-mono text-sm tabular-nums';
  return (
    <div className="mt-2 rounded-2xl border border-teal/40 bg-teal-soft/40 p-4">
      <p className="text-sm font-semibold">{t('rates.title')}</p>
      <p className="text-xs text-muted">{t('rates.hint', { v: num(DEFAULT_RATE_SOM) })}</p>
      <label className="mt-3 flex items-center gap-3 text-sm">
        <span className="w-40">{t('rates.def')}</span>
        <input inputMode="numeric" value={def} onChange={(e) => setDef(e.target.value)} className={input} />
      </label>
      {rods.length ? <p className="mt-3 text-xs font-semibold text-muted">{t('rates.byRod')}</p> : null}
      <div className="mt-1 grid gap-2 sm:grid-cols-2">
        {rods.map((r) => (
          <label key={r} className="flex items-center gap-3 text-sm">
            <span className="w-40 truncate" title={ROD_NAMES[r]?.[lang] ?? r}><b className="font-mono">{r}</b> {ROD_NAMES[r]?.[lang] ?? ''}</span>
            <input inputMode="numeric" placeholder={def} value={byRod[r] ?? ''} onChange={(e) => setByRod((m) => ({ ...m, [r]: e.target.value }))} className={input} />
          </label>
        ))}
      </div>
      {err ? <p role="alert" className="mt-2 text-xs text-red-700">{t('rates.err')}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => void save(false)} className="min-h-10 rounded-full bg-teal px-5 text-sm font-semibold text-white disabled:opacity-60">{t('save')}</button>
        <button type="button" disabled={busy} onClick={() => void save(true)} className="min-h-10 rounded-full border border-line bg-white px-4 text-sm font-semibold">{t('rates.reset')}</button>
        <button type="button" onClick={close} className="min-h-10 px-3 text-sm text-muted">{t('cancel')}</button>
      </div>
    </div>
  );
}

/* ───────────────────────── Prognoz ───────────────────────── */

type FreeRow = { dest: string; rju: Rju | null; total: number; days: number[]; rods: Record<string, number>; first: number };
type Forecast = { rows: FreeRow[]; byDay: number[]; emptyNow: number; unknown: number; loaded: number; model: { kmPerDay: number; unloadDays: number; horizon: number } };

export function FreeView({ card, site, rod, offer }: { card: string; site: boolean; rod: string | null; offer: (d: OfferDraft) => void }) {
  const t = useTranslations('fleet.plus');
  const locale = useLocale();
  const lang = useLang();
  const [f, setF] = useState<Forecast | 'err' | null>(null);
  const [day, setDay] = useState<number | null>(null);
  useEffect(() => { api<Forecast>('/fleet/forecast').then(setF).catch(() => setF('err')); }, []);
  if (f === 'err') return <p role="alert" className="text-sm text-red-700">{t('free.failed')}</p>;
  if (!f) return <p className="text-sm text-muted">{t('loading')}</p>;
  const d0 = today();
  const label = (i: number) => (i === 0 ? t('free.today') : i === 1 ? t('free.tomorrow') : i >= f.model.horizon ? t('free.later', { n: f.model.horizon }) : uzDate(addDays(d0, i), locale));
  // Rod filtri: qatorda shu roddan bo'lmasa chiqmaydi (kun sonlari umumiy qoladi, rod soni alohida)
  const rows = f.rows.filter((r) => (day == null || r.days[day]! > 0) && (!rod || r.rods[rod]));
  const peak = Math.max(1, ...f.byDay);

  return (
    <div>
      <p className="text-sm text-muted">{t('free.lead', { n: f.loaded })}</p>
      <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
        {f.byDay.map((c, i) => (
          <button key={i} type="button" aria-pressed={day === i} onClick={() => setDay(day === i ? null : i)}
            className={`flex flex-col items-center rounded-2xl border px-1 pb-2 pt-2 transition-colors ${day === i ? 'border-teal bg-teal text-white' : 'border-line bg-white hover:border-teal/50'}`}>
            <span className={`text-[11px] font-semibold ${day === i ? 'text-white/80' : 'text-muted'}`}>{label(i)}</span>
            <span className="font-mono text-xl font-bold tabular-nums">{num(c, locale)}</span>
            <span className={`mt-1 h-1 w-10 overflow-hidden rounded-full ${day === i ? 'bg-white/30' : 'bg-sand'}`}><span className={`block h-full ${day === i ? 'bg-white' : 'bg-teal'}`} style={{ width: `${(c / peak) * 100}%` }} /></span>
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">{t('free.side', { e: num(f.emptyNow, locale), u: num(f.unknown, locale) })}</p>

      {rows.length === 0 ? <p className="mt-4 rounded-xl bg-sand p-3 text-sm text-muted">{t('free.none')}</p> : site ? (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-sand/60 text-left text-xs text-muted">
              <tr>
                <th className="px-3 py-2.5 font-semibold">{t('free.col.dest')}</th>
                <th className="px-3 py-2.5 font-semibold">{t('free.col.rod')}</th>
                {f.byDay.map((_, i) => <th key={i} className="px-2 py-2.5 text-center font-semibold">{label(i)}</th>)}
                <th className="px-3 py-2.5 text-right font-semibold">{t('free.col.total')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 80).map((r) => (
                <tr key={r.dest} className="border-t border-line">
                  <td className="px-3 py-2"><b>{r.dest}</b>{r.rju ? <span className="block text-xs text-muted">{t('mtu', { name: rjuLabel(r.rju) })}</span> : null}</td>
                  <td className="px-3 py-2"><Rods rods={r.rods} lang={lang} /></td>
                  {r.days.map((c, i) => (
                    <td key={i} className="px-1 py-2 text-center">
                      {c ? <span className="inline-block min-w-8 rounded-md px-1.5 py-0.5 font-mono text-xs font-bold tabular-nums" style={{ background: `rgba(7,127,132,${0.15 + 0.6 * Math.min(1, c / 20)})`, color: c >= 12 ? '#fff' : '#064E51' }}>{c}</span> : <span className="text-line">·</span>}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-mono font-bold tabular-nums">{r.total}</td>
                  <td className="px-3 py-2 text-right">
                    <OfferBtn onClick={() => offer({ station: r.dest, count: r.days[r.first], readyOn: addDays(d0, Math.min(r.first, f.model.horizon)), rod: topRod(r.rods) })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="mt-3 space-y-2">
          {rows.slice(0, 60).map((r) => (
            <li key={r.dest} className={`${card} p-3`}>
              <div className="flex items-baseline gap-2"><b className="min-w-0 flex-1 truncate text-sm">{r.dest}</b><span className="font-mono text-sm font-bold">{r.total}</span></div>
              <p className="text-xs text-muted">{t('free.firstOn', { d: label(r.first), n: r.days[r.first]! })}</p>
              <div className="mt-1"><Rods rods={r.rods} lang={lang} /></div>
              <div className="mt-2"><OfferBtn wide onClick={() => offer({ station: r.dest, count: r.days[r.first], readyOn: addDays(d0, Math.min(r.first, f.model.horizon)), rod: topRod(r.rods) })} /></div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-muted">{t('free.how', { km: f.model.kmPerDay, u: f.model.unloadDays })}</p>
    </div>
  );
}

const topRod = (rods: Record<string, number>) => Object.entries(rods).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

function Rods({ rods, lang }: { rods: Record<string, number>; lang: 'uz' | 'ru' | 'en' }) {
  const e = Object.entries(rods).sort((a, b) => b[1] - a[1]);
  if (!e.length) return <span className="text-xs text-muted">-</span>;
  return <span className="flex flex-wrap gap-1">{e.slice(0, 4).map(([k, c]) => <span key={k} title={ROD_NAMES[k]?.[lang] ?? k} className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-[11px]">{k} {c}</span>)}</span>;
}

export function OfferBtn({ onClick, wide }: { onClick: () => void; wide?: boolean }) {
  const t = useTranslations('fleet.plus');
  return (
    <button type="button" onClick={onClick} className={`inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-semibold ${wide ? 'w-full min-h-11 border border-teal bg-white text-sm text-teal-ink hover:bg-teal-soft' : 'bg-teal text-white hover:bg-teal/90'}`}>
      <MegaphoneIcon size={14} aria-hidden="true" />{t('offer.cta')}
    </button>
  );
}

/* ───────────────────────── E'lonlar ───────────────────────── */

type Offer = {
  id: string; station: string; rju: Rju | null; rod: string | null; count: number; readyOn: string; toText: string | null; priceSom: number | null; note: string | null;
  createdAt: string; expiresAt: string; status: 'OPEN' | 'CLOSED'; notified: number; views: number; phone: string | null;
};

export function OffersView({ card, site, offer, rev }: { card: string; site: boolean; offer: (d: OfferDraft) => void; rev: number }) {
  const t = useTranslations('fleet.plus');
  const locale = useLocale();
  const lang = useLang();
  const som = useSom();
  const [list, setList] = useState<Offer[] | 'err' | null>(null);
  const load = () => api<Offer[]>('/fleet/offers').then(setList).catch(() => setList('err'));
  useEffect(() => { void load(); }, [rev]);
  async function close(id: string) {
    await post(`/fleet/offers/${id}/close`, {}).catch(() => null);
    void load();
  }
  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted">{t('offers.lead')}</p>
        <Link href="/empty-wagons" className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-white px-4 text-sm font-semibold hover:border-teal">{t('offers.public')} <ArrowRightIcon size={14} aria-hidden="true" /></Link>
        <button type="button" onClick={() => offer({})} className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-teal px-4 text-sm font-semibold text-white"><PlusIcon size={16} aria-hidden="true" />{t('offers.new')}</button>
      </div>
      {list === 'err' ? <p role="alert" className="mt-3 text-sm text-red-700">{t('offers.failed')}</p> : !list ? <p className="mt-3 text-sm text-muted">{t('loading')}</p> : list.length === 0 ? (
        <p className="mt-4 rounded-xl bg-sand p-3 text-sm text-muted">{t('offers.empty')}</p>
      ) : (
        <ul className={site ? 'mt-4 grid gap-3 lg:grid-cols-2 xl:grid-cols-3' : 'mt-3 space-y-2'}>
          {list.map((o) => {
            const open = o.status === 'OPEN' && Date.parse(o.expiresAt) > Date.now();
            return (
              <li key={o.id} className={`${card} p-4 ${open ? '' : 'opacity-60'}`}>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{o.station}</p>
                    <p className="text-xs text-muted">{[o.rju ? t('mtu', { name: rjuLabel(o.rju) }) : '', o.toText ? `→ ${o.toText}` : ''].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="shrink-0 text-right">
                    <span className="block font-mono text-xl font-bold tabular-nums">{o.count}</span>
                    <span className="block text-[11px] text-muted">{o.rod ? (ROD_NAMES[o.rod]?.[lang] ?? o.rod) : t('offer.anyRod')}</span>
                  </span>
                </div>
                <p className="mt-2 text-sm">{t('offers.ready', { d: uzDate(o.readyOn, locale) })} · {o.priceSom ? t('offers.price', { v: som(o.priceSom) }) : t('offers.deal')}</p>
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className={`rounded-full px-2 py-0.5 ${open ? 'bg-teal text-white' : 'bg-line'}`}>{t(open ? 'offers.open' : 'offers.closed')}</span>
                  <span className="rounded-full bg-teal-soft px-2 py-0.5 text-teal-ink">{t('offers.notified', { n: o.notified })}</span>
                  <span className="rounded-full bg-sand px-2 py-0.5">{t('offers.views', { n: o.views })}</span>
                </div>
                {open ? <button type="button" onClick={() => void close(o.id)} className="mt-3 min-h-9 rounded-full border border-line px-3 text-xs font-semibold hover:border-red-300 hover:text-red-700">{t('offers.close')}</button> : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function OfferDrawer({ init, stations, rods, onClose, onDone }: { init: OfferDraft; stations: string[]; rods: string[]; onClose: () => void; onDone: () => void }) {
  const t = useTranslations('fleet.plus');
  const lang = useLang();
  const d0 = today();
  const [f, setF] = useState({
    station: init.station ?? '', count: String(init.count ?? ''), readyOn: init.readyOn ?? d0, rod: init.rod ?? '',
    toText: '', priceSom: '', phone: '', note: '',
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<number | null>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [onClose]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await post<{ id: string; notified: number }>('/fleet/offers', {
        station: f.station, count: Number(f.count), readyOn: f.readyOn, rod: f.rod || null, toText: f.toText || null,
        priceSom: f.priceSom ? Number(f.priceSom.replace(/\s/g, '')) : null, phone: f.phone || null, note: f.note || null,
      });
      setOk(r.notified);
    } catch (x) {
      const code = x instanceof ApiError ? (x.body as { code?: string } | null)?.code : null;
      setErr(code && t.has(`err.${code}`) ? t(`err.${code}`) : t('err.generic'));
    } finally { setBusy(false); }
  }
  const input = 'mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm';
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onClick={onClose} role="presentation">
      <aside role="dialog" aria-modal="true" aria-label={t('offer.title')} onClick={(e) => e.stopPropagation()} className="flex h-full w-full max-w-[460px] flex-col bg-[#F6F4EF] shadow-2xl">
        <div className="flex items-center gap-2 border-b border-line bg-white px-4 py-3">
          <p className="min-w-0 flex-1 font-semibold">{t('offer.title')}</p>
          <button type="button" autoFocus onClick={onClose} aria-label={t('cancel')} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-sand"><XIcon size={18} aria-hidden="true" /></button>
        </div>
        {ok != null ? (
          <div className="flex-1 p-5">
            <CheckCircleIcon size={40} weight="duotone" className="text-teal" aria-hidden="true" />
            <p className="mt-2 font-display text-lg font-bold">{t('offer.done')}</p>
            <p className="mt-1 text-sm text-muted">{ok ? t('offer.doneN', { n: ok }) : t('offer.done0')}</p>
            <button type="button" onClick={onDone} className="mt-5 min-h-11 w-full rounded-full bg-teal text-sm font-semibold text-white">{t('offer.toList')}</button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="flex-1 space-y-3 overflow-y-auto p-4">
            <p className="text-xs text-muted">{t('offer.lead')}</p>
            <label className="block text-sm font-semibold">{t('offer.station')}
              <input required list="fo-stations" value={f.station} onChange={set('station')} className={input} />
              <datalist id="fo-stations">{stations.map((s) => <option key={s} value={s} />)}</datalist>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-semibold">{t('offer.count')}
                <input required type="number" min={1} max={500} value={f.count} onChange={set('count')} className={input} />
              </label>
              <label className="block text-sm font-semibold">{t('offer.readyOn')}
                <input required type="date" min={d0} max={addDays(d0, 30)} value={f.readyOn} onChange={set('readyOn')} className={input} />
              </label>
            </div>
            <label className="block text-sm font-semibold">{t('offer.rod')}
              <select value={f.rod} onChange={set('rod')} className={input}>
                <option value="">{t('offer.anyRod')}</option>
                {[...new Set([...rods, ...Object.keys(ROD_NAMES)])].map((r) => <option key={r} value={r}>{r} · {ROD_NAMES[r]?.[lang] ?? r}</option>)}
              </select>
            </label>
            <label className="block text-sm font-semibold">{t('offer.toText')} <span className="font-normal text-muted">{t('optional')}</span>
              <input value={f.toText} onChange={set('toText')} maxLength={80} placeholder={t('offer.toTextPh')} className={input} />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm font-semibold">{t('offer.price')} <span className="font-normal text-muted">{t('optional')}</span>
                <input inputMode="numeric" value={f.priceSom} onChange={set('priceSom')} placeholder={t('offers.deal')} className={input} />
              </label>
              <label className="block text-sm font-semibold">{t('offer.phone')} <span className="font-normal text-muted">{t('optional')}</span>
                <input type="tel" value={f.phone} onChange={set('phone')} placeholder="+998" className={input} />
              </label>
            </div>
            <label className="block text-sm font-semibold">{t('offer.note')} <span className="font-normal text-muted">{t('optional')}</span>
              <textarea value={f.note} onChange={set('note')} maxLength={300} rows={3} className={`${input} py-2`} />
            </label>
            {err ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</p> : null}
            <button type="submit" disabled={busy} className="min-h-12 w-full rounded-full bg-teal text-sm font-semibold text-white disabled:opacity-60">{t('offer.submit')}</button>
            <p className="text-xs text-muted">{t('offer.who')}</p>
          </form>
        )}
      </aside>
    </div>
  );
}

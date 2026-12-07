'use client';
/**
 * «Mening vagonlarim»: vagon operatorining ish joyi (sayt kabineti va Mini App bir xil komponent).
 *
 * Egasi (2026-12-05): operator obuna olib butun ishini shu yerda yuritsin. Shuning uchun park ro'yxatidan
 * oldin qaror uchun uch bo'lim:
 *  - Mos so'rovlar: ochiq temir yo'l so'rovlari, bo'sh vagoni turgan yoki yuklangan vagoni tushirishga
 *    borayotgan stansiyadan (yoki shu MTU dan). Bir bosishda narx taklifi.
 *  - Qaytish yuki: tushirishga ketayotgan vagonlar manzil bo'yicha, har manzilda nechta so'rov bor.
 *  - Bo'sh vagonlar: stansiya bo'yicha, turlari va eng uzoq turgani.
 * Ro'yxat avvalgidek: qaysi vagon qayerda, poyezd tarkibi bayroqlar bilan.
 * Rod filtri (ПВ, КР, ЦЕМ...) sonlar, Nazorat, Oqim va Ro'yxatga birga qo'llanadi: operator bir rod bilan ishlaydi.
 * Oqim: vagonlar qayerdan qayerga, xaritada (FleetFlow.tsx).
 * Zarar, Prognoz, E'lonlar (2026-12-07): FleetPlus.tsx.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, FileXlsIcon, MagnifyingGlassIcon, SealCheckIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { FLEET_ISSUES, FLEET_LIMITS, LISTING_LABELS, ROD_NAMES, fleetIssuesOf, fleetLoss, type FleetRates, opDays, opLabelUz, rodCounts, type FleetIssue, type Rju, type WagonType } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api, post } from '@/lib/api';
import { rjuLabel, uzDate, uzDateTime } from '@/lib/format';
import { openOut } from '@/lib/open-out';
import { useLang } from '@/components/kabinet/bits';
import { FleetFlowView } from './FleetFlow';
import { FreeView, LossView, OfferBtn, OfferDrawer, OffersView, type OfferDraft } from './FleetPlus';
import { Flag } from './Flag';
import { WagonCard, WagonDrawer, type Wagon } from './WagonCard';

type Park = { org: { id: string; name: string }; park: { company: string; ref: number; count: number; wagons: Wagon[] }; idleDays: number; rates: FleetRates; ratesSet: boolean };
type Count = { here: number; near: number };
type Req = {
  id: string; no: string; title: string; direction: string | null; fromText: string | null; toText: string | null; cargoName: string | null;
  wagonType: string | null; wagonsCount: number | null; loadDate: string | null; createdAt: string; offersCount: number;
  empty: Count; coming: Count; fromRju: Rju | null; offered: boolean;
};
type DestRow = { dest: string; rju: Rju | null; wagons: number; cargo: string[]; requestsHere: number; requestsNear: number; nos: string[] };
type StationRow = { station: string; rju: Rju | null; empty: number; types: Record<string, number>; rods?: Record<string, number>; maxIdle: number | null; requestsHere: number; requestsNear: number; nos: string[] };
type Matches = { requests: Req[]; dests: DestRow[]; stations: StationRow[]; open: number };
type Filter = 'all' | 'loaded' | 'empty' | 'inTrain' | 'idle';
type Tab = 'ctl' | 'flow' | 'loss' | 'free' | 'offers' | 'match' | 'back' | 'empty' | 'list';

const PAGE = 60;
/** Saytdagi KPI plitkalari ranglari (Oqim plitkalari bilan bir xil uslub). */
const KC = { total: '#002352', loaded: '#077F84', empty: '#8A94A6', inTrain: '#1D4ED8' } as const;
/** Saytda kartalar setkada: keng ekranda 2-3 ustun. */
const GRID = 'mt-4 grid gap-3 lg:grid-cols-2 xl:grid-cols-3';
const key = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** external: Mini App ichida tashkilot sahifasi (sayt) Telegram brauzerida ochilsin, web view almashmasin. */
export function FleetView({ orgHref, card, external }: { orgHref: string; card: string; external?: boolean }) {
  const t = useTranslations('fleet');
  const locale = useLocale();
  const [data, setData] = useState<Park | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [m, setM] = useState<Matches | 'err' | null>(null);
  const [tab, setTab] = useState<Tab>('ctl');
  const [only, setOnly] = useState<{ label: string; nos: string[] } | null>(null);
  const [rod, setRod] = useState<string | null>(null);
  // KPI plitkasi bosilganda Ro'yxat shu holat bilan ochiladi
  const [listF, setListF] = useState<Filter>('all');
  const site = !external;
  // E'lon formasi (prognoz, bo'sh stansiya yoki E'lonlar bo'limidan); offRev: ro'yxatni qayta yuklash
  const [draft, setDraft] = useState<OfferDraft | null>(null);
  const [offRev, setOffRev] = useState(0);

  useEffect(() => {
    api<Park>('/fleet/me')
      .then((p) => {
        setData(p);
        // Mos so'rovlar park bilan bir manbadan: park ochilmasa so'ralmaydi
        api<Matches>('/fleet/matches').then(setM).catch(() => setM('err'));
      })
      .catch((e) => setErr(e instanceof ApiError ? (e.body?.code ?? 'generic') : 'generic'));
  }, []);

  if (err === 'FLEET_LINK') {
    return (
      <section className={`${card} p-5`}>
        <h2 className="font-display text-lg font-bold">{t('link.title')}</h2>
        <p className="mt-2 text-sm text-muted">{t('link.body')}</p>
      </section>
    );
  }
  if (err === 'FLEET_NONE') {
    return (
      <section className={`${card} p-5`}>
        <h2 className="font-display text-lg font-bold">{t('none.title')}</h2>
        <p className="mt-2 text-sm text-muted">{t('none.body')}</p>
        <Link href={orgHref} onClick={external ? openOut(locale, orgHref) : undefined} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-teal px-5 text-sm font-semibold text-white">{t('none.cta')}</Link>
      </section>
    );
  }
  if (err) return <p role="alert" className="rounded-card border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{t(`errors.${['FLEET_NOT_CONFIGURED', 'FLEET_UPSTREAM'].includes(err) ? err : 'generic'}`)}</p>;
  if (!data) return <p className="text-sm text-muted">{t('title')}</p>;

  const rods = rodCounts(data.park.wagons);
  const view: Park = rod ? { ...data, park: { ...data.park, wagons: data.park.wagons.filter((w) => w.rod === rod) } } : data;
  const ws = view.park.wagons;
  const n = { total: ws.length, loaded: ws.filter((w) => w.loaded).length, empty: ws.filter((w) => !w.loaded).length, inTrain: ws.filter((w) => w.train).length };
  const mm = m && m !== 'err' ? m : null;
  const ref = data.park.ref || Date.now();
  // Oqimda rod tugmalari o'rniga Oqim ichidagi rod kartalari (bir xil filtr)
  const rodOn = tab === 'ctl' || tab === 'list' || tab === 'loss' || tab === 'free';
  const issueN = ws.filter((w) => fleetIssuesOf(w, ref).length > 0).length;
  const TABS: { k: Tab; n: number | null }[] = [
    { k: 'ctl', n: issueN },
    // Egasi (2026-12-05): Oqim diagrammasi Mini App da kerak emas, faqat saytda
    ...(external ? [] : [{ k: 'flow' as const, n: null }]),
    { k: 'loss', n: fleetLoss(ws, ref, data.rates).wagons.length },
    { k: 'free', n: null },
    { k: 'offers', n: null },
    { k: 'match', n: mm ? mm.requests.length : null },
    { k: 'back', n: mm ? mm.dests.length : null },
    { k: 'empty', n: mm ? mm.stations.length : null },
    { k: 'list', n: ws.length },
  ];
  const showReqs = (label: string, nos: string[]) => { setOnly({ label, nos }); setTab('match'); };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="inline-flex items-center gap-1 rounded-full bg-teal-soft px-2.5 py-1 text-xs font-semibold text-teal-ink"><SealCheckIcon size={14} weight="fill" aria-hidden="true" />{t('verified')}</p>
        <p className="text-sm font-semibold">{data.org.name}</p>
        {site && data.park.ref ? <p className="text-xs text-muted">· {t('asOf', { at: uzDateTime(new Date(data.park.ref).toISOString(), locale) })}</p> : null}
        {/* Saytda Excel sarlavhada; Mini App da Nazorat ichida (Telegram chatga fayl) */}
        {site ? <XlsButton external={false} compact /> : null}
      </div>
      {!site && data.park.ref ? <p className="mt-1 text-xs text-muted">{t('asOf', { at: uzDateTime(new Date(data.park.ref).toISOString(), locale) })}</p> : null}

      {site ? (
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-live="polite">
          {(['total', 'loaded', 'empty', 'inTrain'] as const).map((k) => {
            const pct = Math.round((n[k] / Math.max(1, n.total)) * 100);
            return (
              <button key={k} type="button" onClick={() => { setListF(k === 'total' ? 'all' : k); setTab('list'); setOnly(null); }}
                className="relative overflow-hidden rounded-2xl border border-line bg-white px-4 pb-3 pt-3 text-left transition-colors hover:border-navy/40">
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: KC[k] }} />
                <span className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
                  {t(`kpi.${k}`)}{k !== 'total' ? <span className="font-mono normal-case tracking-normal">{pct}%</span> : null}
                </span>
                <span className="mt-1 block font-mono text-[30px] font-bold leading-none tabular-nums" style={{ color: k === 'total' ? undefined : KC[k] }}>{n[k].toLocaleString('ru-RU')}</span>
                <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-sand"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: KC[k] }} /></span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mt-4 grid max-w-2xl grid-cols-4 gap-2 text-center" aria-live="polite">
          {(['total', 'loaded', 'empty', 'inTrain'] as const).map((k) => (
            <div key={k} className={`${card} px-1 py-2.5`}><p className="font-mono text-lg font-bold tabular-nums">{n[k]}</p><p className="text-[11px] text-muted">{t(`kpi.${k}`)}</p></div>
          ))}
        </div>
      )}

      {rods.length > 1 && rodOn ? <RodChips rods={rods} total={data.park.wagons.length} rod={rod} set={setRod} /> : null}

      <div role="tablist" aria-label={t('title')} className={site ? 'no-scrollbar mt-6 flex gap-1 overflow-x-auto border-b border-line' : 'no-scrollbar -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4'}>
        {TABS.map(({ k, n: c }) => {
          const on = tab === k;
          const go = () => { setTab(k); if (k !== 'match') setOnly(null); if (k === 'list') setListF('all'); };
          return site ? (
            <button key={k} type="button" role="tab" aria-selected={on} onClick={go}
              className={`relative flex min-h-12 shrink-0 items-center gap-2 px-4 text-[15px] font-semibold transition-colors ${on ? 'text-navy after:absolute after:inset-x-2 after:-bottom-px after:h-[3px] after:rounded-full after:bg-navy' : 'text-muted hover:text-ink'}`}>
              {t(`tab.${k}`)}
              {c != null ? <span className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums ${on ? 'bg-navy text-white' : 'bg-sand text-ink'}`}>{c}</span> : null}
            </button>
          ) : (
            <button key={k} type="button" role="tab" aria-selected={on} onClick={go}
              className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${on ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
              {t(`tab.${k}`)}
              {c != null ? <span className={`rounded-full px-1.5 font-mono text-[11px] tabular-nums ${on ? 'bg-white/20' : 'bg-sand'}`}>{c}</span> : null}
            </button>
          );
        })}
      </div>

      <div className={site ? 'mt-5' : 'mt-4 max-w-2xl'}>
        {tab === 'loss' ? <LossView key={rod ?? ''} wagons={ws} refAt={ref} rates={data.rates} ratesSet={data.ratesSet} card={card} site={site} onRates={(rates, ratesSet) => setData({ ...data, rates, ratesSet })} />
          : tab === 'free' ? <FreeView card={card} site={site} rod={rod} offer={setDraft} />
          : tab === 'offers' ? <OffersView card={card} site={site} offer={setDraft} rev={offRev} />
          : tab === 'flow' ? <FleetFlowView wagons={data.park.wagons} card={card} refAt={ref} idleDays={data.idleDays} company={data.park.company} rod={rod} setRod={setRod} /> : tab === 'ctl' ? <Control key={rod ?? ''} data={view} card={card} external={external} site={site} /> : tab === 'list' ? <ParkList key={`${rod ?? ''}|${listF}`} data={view} card={card} site={site} initial={listF} /> : m === 'err' ? (
          <p role="alert" className="text-sm text-red-700">{t('matchFailed')}</p>
        ) : !mm ? <p className="text-sm text-muted">{t('matchLoading')}</p> : tab === 'match' ? (
          <Requests m={mm} card={card} only={only} clear={() => setOnly(null)} site={site} />
        ) : tab === 'back' ? (
          <Dests rows={mm.dests} card={card} show={showReqs} site={site} />
        ) : (
          <Stations rows={mm.stations} card={card} show={showReqs} idleDays={data.idleDays} site={site} offer={setDraft} />
        )}
      </div>
      {draft ? (
        <OfferDrawer init={draft} onClose={() => setDraft(null)} onDone={() => { setDraft(null); setOffRev((n) => n + 1); setTab('offers'); }}
          stations={[...new Set(data.park.wagons.flatMap((w) => (w.loaded ? [w.dest] : [w.station])).filter(Boolean))].sort()}
          rods={rods.map(([r]) => r)} />
      ) : null}
    </div>
  );
}

/** Rod filtri: kod va soni; to'liq nomi izohda. "Hammasi" filtrni oladi. */
function RodChips({ rods, total, rod, set }: { rods: [string, number][]; total: number; rod: string | null; set: (r: string | null) => void }) {
  const t = useTranslations('fleet');
  const lang = useLang();
  const chip = (on: boolean) => `flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold ${on ? 'border-teal bg-teal text-white' : 'border-line bg-white'}`;
  return (
    <div role="group" aria-label={t('rodLabel')} className="no-scrollbar -mx-4 mt-3 flex items-center gap-1.5 overflow-x-auto px-4">
      <span className="shrink-0 text-xs font-semibold text-muted">{t('rodLabel')}</span>
      <button type="button" aria-pressed={!rod} onClick={() => set(null)} className={chip(!rod)}>{t('rodAll')} <span className="font-mono tabular-nums opacity-80">{total}</span></button>
      {rods.map(([r, c]) => (
        <button key={r} type="button" aria-pressed={rod === r} title={ROD_NAMES[r]?.[lang] ?? r} onClick={() => set(rod === r ? null : r)} className={chip(rod === r)}>
          {r} <span className="font-mono tabular-nums opacity-80">{c}</span>
        </button>
      ))}
    </div>
  );
}

/** Mos so'rov kartasi: qayerdan qayerga, yuk, qancha vagon va operatorning qaysi vagonlari mos. */
function Requests({ m, card, only, clear, site }: { m: Matches; card: string; only: { label: string; nos: string[] } | null; clear: () => void; site?: boolean }) {
  const t = useTranslations('fleet');
  const locale = useLocale();
  const lang = useLang();
  const list = only ? m.requests.filter((r) => only.nos.includes(r.no)) : m.requests;
  return (
    <div>
      <p className="text-sm text-muted">{t('matchLead', { open: m.open, n: m.requests.length })}</p>
      {only ? (
        <button type="button" onClick={clear} className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sand px-3 text-xs font-semibold">
          {t('onlyFor', { label: only.label })} <XIcon size={12} aria-hidden="true" />
        </button>
      ) : null}
      {list.length === 0 ? <p className="mt-3 rounded-xl bg-sand p-3 text-sm text-muted">{t('matchEmpty')}</p> : null}
      <ul className={site ? GRID : 'mt-3 space-y-2'}>
        {list.map((r) => {
          const chips: [string, number, string][] = [
            ['emptyHere', r.empty.here, 'bg-teal text-white'], ['emptyNear', r.empty.near, 'bg-teal-soft text-teal-ink'],
            ['comingHere', r.coming.here, 'bg-navy text-white'], ['comingNear', r.coming.near, 'bg-sand text-navy'],
          ];
          return (
            <li key={r.id} className={`${card} flex flex-col p-3 ${site ? 'p-4' : ''}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold">{r.no}</span>
                {r.direction ? <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold">{t(`dir.${r.direction}`)}</span> : null}
                <span className="ml-auto text-xs text-muted">{t('offersN', { n: r.offersCount })}</span>
              </div>
              <p className="mt-1 text-sm font-semibold">{r.fromText} <span className="text-muted">→</span> {r.toText}</p>
              <p className="text-xs text-muted">
                {[r.cargoName, r.wagonType ? LISTING_LABELS[lang].wagonType[r.wagonType as WagonType] : '', r.wagonsCount ? t('wagonsN', { n: r.wagonsCount }) : '',
                  r.loadDate ? t('loadOn', { d: uzDate(r.loadDate, locale) }) : '', r.fromRju ? t('mtu', { name: rjuLabel(r.fromRju) }) : ''].filter(Boolean).join(' · ')}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {chips.filter(([, c]) => c > 0).map(([k, c, cls]) => (
                  <span key={k} className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{t(`chip.${k}`, { n: c })}</span>
                ))}
              </div>
              <Link href={`/tg/rail/${r.no}`} className={`mt-3 flex min-h-11 items-center justify-center gap-1.5 rounded-full text-sm font-semibold ${r.offered ? 'border border-line bg-white' : 'bg-teal text-white'}`}>
                {r.offered ? t('offeredSee') : t('offer')} <ArrowRightIcon size={14} aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReqButton({ here, near, nos, label, show }: { here: number; near: number; nos: string[]; label: string; show: (label: string, nos: string[]) => void }) {
  const t = useTranslations('fleet');
  if (!nos.length) return <p className="mt-2 text-xs text-muted">{t('noReqs')}</p>;
  return (
    <button type="button" onClick={() => show(label, nos)} className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-teal-soft px-3 text-left text-sm text-teal-ink">
      <span className="flex-1"><b>{t('reqs', { n: nos.length })}</b>{' '}<span className="text-xs">{[here ? t('reqHere', { n: here }) : '', near ? t('reqNear', { n: near }) : ''].filter(Boolean).join(', ')}</span></span>
      <ArrowRightIcon size={16} aria-hidden="true" />
    </button>
  );
}

/** Qaytish yuki: tushirishga ketayotgan vagonlar manzil bo'yicha. */
function Dests({ rows, card, show, site }: { rows: DestRow[]; card: string; show: (label: string, nos: string[]) => void; site?: boolean }) {
  const t = useTranslations('fleet');
  if (!rows.length) return <p className="rounded-xl bg-sand p-3 text-sm text-muted">{t('backEmpty')}</p>;
  return (
    <div>
      <p className="text-sm text-muted">{t('backLead')}</p>
      <ul className={site ? GRID : 'mt-3 space-y-2'}>
        {rows.map((d) => (
          <li key={d.dest} className={`${card} p-3`}>
            <div className="flex items-baseline gap-2">
              <p className="min-w-0 flex-1 truncate text-sm font-bold">{d.dest}</p>
              <span className="shrink-0 font-mono text-sm font-bold tabular-nums">{t('wagonsN', { n: d.wagons })}</span>
            </div>
            <p className="truncate text-xs text-muted">{[d.rju ? t('mtu', { name: rjuLabel(d.rju) }) : '', d.cargo.join(', ')].filter(Boolean).join(' · ')}</p>
            <ReqButton here={d.requestsHere} near={d.requestsNear} nos={d.nos} label={d.dest} show={show} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Bo'sh vagonlar stansiya bo'yicha: eng uzoq turganlari oldinda. */
function Stations({ rows, card, show, idleDays, site, offer }: { rows: StationRow[]; card: string; show: (label: string, nos: string[]) => void; idleDays: number; site?: boolean; offer: (d: OfferDraft) => void }) {
  const t = useTranslations('fleet');
  const lang = useLang();
  if (!rows.length) return <p className="rounded-xl bg-sand p-3 text-sm text-muted">{t('emptyNone')}</p>;
  const typeName = (k: string) => (k === 'OTHER' ? t('typeOther') : LISTING_LABELS[lang].wagonType[k as WagonType] ?? k);
  return (
    <div>
      <p className="text-sm text-muted">{t('emptyLead')}</p>
      <ul className={site ? GRID : 'mt-3 space-y-2'}>
        {rows.map((s) => (
          <li key={s.station} className={`${card} p-3`}>
            <div className="flex items-baseline gap-2">
              <p className="min-w-0 flex-1 truncate text-sm font-bold">{s.station}</p>
              <span className="shrink-0 font-mono text-sm font-bold tabular-nums">{t('emptyN', { n: s.empty })}</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
              {s.rju ? <span className="text-muted">{t('mtu', { name: rjuLabel(s.rju) })}</span> : null}
              {s.rods && Object.keys(s.rods).length
                ? Object.entries(s.rods).sort((a, b) => b[1] - a[1]).map(([k, c]) => <span key={k} title={ROD_NAMES[k]?.[lang] ?? k} className="rounded-full bg-sand px-2 py-0.5">{k} {c}</span>)
                : Object.entries(s.types).map(([k, c]) => <span key={k} className="rounded-full bg-sand px-2 py-0.5">{typeName(k)} {c}</span>)}
              {s.maxIdle != null && s.maxIdle >= idleDays ? <span className="rounded-full bg-amber-soft px-2 py-0.5 font-semibold text-amber-ink">{t('maxIdle', { n: Math.floor(s.maxIdle) })}</span> : null}
            </div>
            <ReqButton here={s.requestsHere} near={s.requestsNear} nos={s.nos} label={s.station} show={show} />
            <div className="mt-2"><OfferBtn wide onClick={() => offer({ station: s.station, count: s.empty, rod: s.rods ? (Object.entries(s.rods).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null) : null })} /></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Park ro'yxati: Mini App da kartalar; saytda jadval, qator bosilsa o'ngda to'liq karta. */
function ParkList({ data, card, issue, site, initial }: { data: Park; card: string; issue?: FleetIssue; site?: boolean; initial?: Filter }) {
  const t = useTranslations('fleet');
  const locale = useLocale();
  const [f, setF] = useState<Filter>(initial ?? 'all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(site ? 100 : PAGE);
  const [pick, setPick] = useState<Wagon | null>(null);

  const ref = data.park.ref || Date.now();
  const ws = useMemo(() => (issue
    ? data.park.wagons.filter((w) => fleetIssuesOf(w, ref).includes(issue)).sort((a, b) => (opDays(b, ref) ?? 0) - (opDays(a, ref) ?? 0))
    : data.park.wagons), [data, issue, ref]);
  const idleDays = data.idleDays;
  const isIdle = (w: Wagon) => !w.loaded && !w.train && (w.idleDays ?? 0) >= idleDays;
  const pass = (w: Wagon, x: Filter) => x === 'all' || (x === 'loaded' ? w.loaded : x === 'empty' ? !w.loaded : x === 'inTrain' ? !!w.train : isIdle(w));
  const list = useMemo(() => {
    const k = key(q);
    return ws.filter((w) => pass(w, f) && (!k || w.no.includes(k) || key(w.station).includes(k) || key(w.dest).includes(k)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ws, f, q, idleDays]);

  const idleN = ws.filter(isIdle).length;
  const FILTERS: Filter[] = ['all', 'loaded', 'empty', 'inTrain', 'idle'];
  const more = () => setShown((s) => s + (site ? 100 : PAGE));

  const banner = idleN && !issue && f !== 'idle' ? (
    <button type="button" onClick={() => { setF('idle'); setShown(site ? 100 : PAGE); }} className="w-full rounded-xl border border-amber/40 bg-amber-soft p-3 text-left text-sm text-amber-ink">
      {t('idleBanner', { n: idleN, days: idleDays })}
    </button>
  ) : null;
  const search = (
    <label className={`relative block ${site ? 'w-full sm:w-80' : 'mt-3'}`}>
      <MagnifyingGlassIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
      <input value={q} onChange={(e) => { setQ(e.target.value); setShown(site ? 100 : PAGE); }} placeholder={t('searchPh')} aria-label={t('searchPh')}
        className="min-h-11 w-full rounded-full border border-line bg-white pl-9 pr-4 text-sm" />
    </label>
  );
  const chips = (
    <div className={`no-scrollbar flex gap-2 overflow-x-auto ${site ? '' : '-mx-4 mt-3 px-4'} ${issue ? 'hidden' : ''}`}>
      {FILTERS.map((x) => (
        <button key={x} type="button" onClick={() => { setF(x); setShown(site ? 100 : PAGE); }} aria-pressed={f === x}
          className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${f === x ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
          {t(`filter.${x}`, { days: idleDays })}
          {site ? <span className="font-mono tabular-nums opacity-70">{ws.filter((w) => pass(w, x)).length}</span> : null}
        </button>
      ))}
    </div>
  );

  if (!site) {
    return (
      <div>
        {banner}
        {search}
        {chips}
        {list.length === 0 ? <p className="mt-4 text-sm text-muted">{t('empty')}</p> : null}
        <ul className="mt-3 space-y-2">
          {list.slice(0, shown).map((w) => <WagonCard key={w.no} w={w} refAt={ref} idleDays={idleDays} company={data.park.company} card={card} />)}
        </ul>
        {list.length > shown ? (
          <button type="button" onClick={more} className="mt-3 min-h-11 w-full rounded-full border border-line bg-white text-sm font-semibold">{t('more', { n: list.length - shown })}</button>
        ) : null}
      </div>
    );
  }

  const opText = (w: Wagon) => (locale === 'uz' ? opLabelUz(w.op) : w.op);
  return (
    <div>
      {banner ? <div className="mb-3">{banner}</div> : null}
      <div className="flex flex-wrap items-center gap-3">{search}{chips}</div>
      {list.length === 0 ? <p className="mt-4 rounded-xl bg-sand p-3 text-sm text-muted">{t('empty')}</p> : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[960px] text-sm">
            <thead className="bg-sand/60 text-left text-xs text-muted">
              <tr>{(['no', 'rod', 'state', 'now', 'dest', 'cargo', 'op', 'train'] as const).map((c) => <th key={c} className="whitespace-nowrap px-3 py-2.5 font-semibold">{t(`col.${c}`)}</th>)}</tr>
            </thead>
            <tbody>
              {list.slice(0, shown).map((w) => {
                const d = opDays(w, ref);
                const arrived = !!w.dest && key(w.dest) === key(w.station);
                return (
                  <tr key={w.no} onClick={() => setPick(w)} className="cursor-pointer border-t border-line align-top hover:bg-sand/40">
                    <td className="px-3 py-2.5">
                      <button type="button" onClick={(e) => { e.stopPropagation(); setPick(w); }} className="font-mono font-bold tabular-nums text-navy hover:underline">{w.no}</button>
                    </td>
                    <td className="px-3 py-2.5">{w.rod ? <span className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-xs font-semibold">{w.rod}</span> : '-'}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${w.loaded ? 'bg-teal text-white' : 'bg-line text-ink'}`}>{t(`state.${w.loaded ? 'loaded' : 'empty'}`)}</span>
                      {isIdle(w) ? <span className="ml-1 rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-ink">{t('idle', { n: Math.floor(w.idleDays ?? 0) })}</span> : null}
                    </td>
                    <td className="px-3 py-2.5 font-semibold">{w.station || '-'}</td>
                    <td className="px-3 py-2.5">
                      {w.dest && !arrived ? <span className="inline-flex items-center gap-1.5">{w.destCountry ? <Flag c={w.destCountry} /> : null}{w.dest}</span>
                        : arrived ? <span className="font-semibold text-amber-ink">↓ {w.dest}</span> : <span className="text-muted">-</span>}
                    </td>
                    <td className="max-w-[220px] truncate px-3 py-2.5 text-muted" title={w.cargo}>{w.loaded ? w.cargo || '-' : '-'}</td>
                    <td className="px-3 py-2.5 text-xs">
                      <span className="block max-w-[240px] truncate" title={opText(w)}>{opText(w) || '-'}</span>
                      {d != null && d >= 1 ? <span className={d >= 3 ? 'font-semibold text-amber-ink' : 'text-muted'}>{t('daysAgo', { n: Math.floor(d) })}</span> : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-muted">{w.train || '-'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {list.length > shown ? (
        <button type="button" onClick={more} className="mt-3 min-h-11 w-full rounded-full border border-line bg-white text-sm font-semibold">{t('more', { n: list.length - shown })}</button>
      ) : null}
      {pick ? <WagonDrawer w={pick} onClose={() => setPick(null)} refAt={ref} idleDays={idleDays} company={data.park.company} title={t('cardTitle')} /> : null}
    </div>
  );
}

/**
 * Nazorat: operator har kuni ko'radigan muammolar. Toifa bosilsa shu vagonlar ro'yxati (eng uzoq turgani oldinda).
 * Excel: saytda yuklab olinadi, Mini App da Telegram chatga fayl bo'lib boradi.
 */
function Control({ data, card, external, site }: { data: Park; card: string; external?: boolean; site?: boolean }) {
  const t = useTranslations('fleet');
  const [open, setOpen] = useState<FleetIssue | null>(null);
  const ref = data.park.ref || Date.now();
  const counts = useMemo(() => {
    const c = Object.fromEntries(FLEET_ISSUES.map((k) => [k, 0])) as Record<FleetIssue, number>;
    for (const w of data.park.wagons) for (const k of fleetIssuesOf(w, ref)) c[k]++;
    return c;
  }, [data, ref]);

  if (open) {
    return (
      <div>
        <button type="button" onClick={() => setOpen(null)} className="mb-3 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sand px-3 text-xs font-semibold">
          {t(`issue.${open}.title`)} · {counts[open]} <XIcon size={12} aria-hidden="true" />
        </button>
        <ParkList data={data} card={card} issue={open} site={site} />
      </div>
    );
  }
  return (
    <div>
      {site ? null : <XlsButton external={external} card={card} />}
      <ul className={site ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'mt-3 space-y-2'}>
        {FLEET_ISSUES.map((k) => (
          <li key={k}>
            <button type="button" disabled={!counts[k]} onClick={() => setOpen(k)}
              className={`${card} flex w-full items-center gap-3 text-left transition-colors disabled:opacity-60 ${site ? 'h-full p-4 hover:border-navy/40' : 'p-3'}`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${counts[k] ? 'bg-amber-soft text-amber-ink' : 'bg-teal-soft text-teal-ink'}`}>
                {counts[k] ? <WarningIcon size={20} weight="duotone" aria-hidden="true" /> : <SealCheckIcon size={20} weight="duotone" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t(`issue.${k}.title`)}</span>
                <span className="block text-xs text-muted">{t(`issue.${k}.hint`, { n: (FLEET_LIMITS as Record<string, number>)[k] ?? 0 })}</span>
              </span>
              <span className={`shrink-0 font-mono font-bold tabular-nums ${site ? 'text-2xl' : 'text-lg'}`}>{counts[k]}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{t('digestNote')}</p>
    </div>
  );
}

/** Park Excel: saytda yuklab olinadi, Mini App da Telegram chatga fayl bo'lib boradi. compact: sarlavhadagi kichik tugma. */
function XlsButton({ external, card, compact }: { external?: boolean; card?: string; compact?: boolean }) {
  const t = useTranslations('fleet');
  const [xls, setXls] = useState<'idle' | 'busy' | 'sent' | 'err'>('idle');
  async function excel() {
    setXls('busy');
    try {
      if (external) {
        const r = await post<{ sent: boolean }>('/fleet/export/telegram', {});
        setXls(r.sent ? 'sent' : 'err');
      } else {
        const res = await fetch('/api/v1/fleet/export', { credentials: 'include' });
        if (!res.ok) throw new Error(String(res.status));
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement('a');
        a.href = url; a.download = (res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1]) ?? 'park.xlsx';
        a.click(); URL.revokeObjectURL(url);
        setXls('idle');
      }
    } catch { setXls('err'); }
  }
  const label = xls === 'sent' ? t('xlsSent') : xls === 'err' ? t('xlsFailed') : t(external ? 'xlsBot' : 'xlsDownload');
  if (compact) {
    return (
      <button type="button" onClick={() => void excel()} disabled={xls === 'busy'}
        className="ml-auto inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-semibold hover:border-teal disabled:opacity-60">
        <FileXlsIcon size={18} weight="duotone" className="text-teal" aria-hidden="true" />{label}
      </button>
    );
  }
  return (
    <button type="button" onClick={() => void excel()} disabled={xls === 'busy'}
      className={`${card} flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm font-semibold disabled:opacity-60`}>
      <FileXlsIcon size={22} weight="duotone" className="shrink-0 text-teal" aria-hidden="true" />
      <span className="flex-1">{label}</span>
      <ArrowRightIcon size={16} aria-hidden="true" />
    </button>
  );
}

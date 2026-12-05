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
 * Rod filtri (ПВ, КР, ЦЕМ...) sonlar, Nazorat va Ro'yxatga birga qo'llanadi: operator bir rod bilan ishlaydi.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRightIcon, CaretDownIcon, CaretUpIcon, FileXlsIcon, MagnifyingGlassIcon, SealCheckIcon, TrainIcon, WarningIcon, XIcon } from '@phosphor-icons/react';
import { FLEET_ISSUES, FLEET_LIMITS, LISTING_LABELS, ROD_NAMES, fleetIssuesOf, opDays, opLabelUz, rodCounts, type FleetIssue, type Rju, type WagonType } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api, post } from '@/lib/api';
import { rjuLabel, uzDate, uzDateTime } from '@/lib/format';
import { openOut } from '@/lib/open-out';
import { useLang } from '@/components/kabinet/bits';

type Wagon = {
  no: string; station: string; mtu: string; op: string; loaded: boolean; cargo: string; dest: string; from: string; loadDate: string;
  train: string; trainSize: number; idleDays: number | null; opAt: number | null; rod?: string;
};
type Park = { org: { id: string; name: string }; park: { company: string; ref: number; count: number; wagons: Wagon[] }; idleDays: number };
type TrainWagon = { no: string; owner: string; company: string; country: string; loaded: boolean; cargo: string };
type Train = { ix: string; count: number; station: string; wagons: TrainWagon[] };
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
type Tab = 'ctl' | 'match' | 'back' | 'empty' | 'list';

/** Davlat bayrog'i oddiy chiziqlar bilan: emoji bayroq Windows'da ikki harf bo'lib chiqadi. */
const FLAG: Record<string, { bg: string; title: string }> = {
  UZ: { bg: 'linear-gradient(#1eb5e6 0 33%,#fff 33% 38%,#c00 38% 40%,#fff 40% 60%,#c00 60% 62%,#fff 62% 67%,#1eb53a 67%)', title: "O'zbekiston" },
  KZ: { bg: '#00afca', title: "Qozog'iston" },
  RU: { bg: 'linear-gradient(#fff 0 33%,#0039a6 33% 66%,#d52b1e 66%)', title: 'Rossiya' },
  TJ: { bg: 'linear-gradient(#cc0000 0 30%,#fff 30% 70%,#006600 70%)', title: 'Tojikiston' },
  KG: { bg: '#e8112d', title: "Qirg'iziston" },
  TM: { bg: '#00843d', title: 'Turkmaniston' },
  AF: { bg: 'linear-gradient(90deg,#000 0 33%,#d32011 33% 66%,#007a36 66%)', title: "Afg'oniston" },
};
function Flag({ c }: { c: string }) {
  const f = FLAG[c];
  return <span title={f?.title ?? '-'} aria-label={f?.title ?? '-'} className="inline-block h-3 w-[18px] shrink-0 rounded-[2px] border border-line" style={{ background: f?.bg ?? 'var(--color-line, #ddd)' }} />;
}

const PAGE = 60;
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
  const rodOn = tab === 'ctl' || tab === 'list';
  const issueN = ws.filter((w) => fleetIssuesOf(w, ref).length > 0).length;
  const TABS: { k: Tab; n: number | null }[] = [
    { k: 'ctl', n: issueN },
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
      </div>
      {data.park.ref ? <p className="mt-1 text-xs text-muted">{t('asOf', { at: uzDateTime(new Date(data.park.ref).toISOString(), locale) })}</p> : null}

      <div className="mt-4 grid grid-cols-4 gap-2 text-center" aria-live="polite">
        {(['total', 'loaded', 'empty', 'inTrain'] as const).map((k) => (
          <div key={k} className={`${card} px-1 py-2.5`}><p className="font-mono text-lg font-bold tabular-nums">{n[k]}</p><p className="text-[11px] text-muted">{t(`kpi.${k}`)}</p></div>
        ))}
      </div>

      {rods.length > 1 && rodOn ? <RodChips rods={rods} total={data.park.wagons.length} rod={rod} set={setRod} /> : null}

      <div role="tablist" aria-label={t('title')} className="no-scrollbar -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4">
        {TABS.map(({ k, n: c }) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (k !== 'match') setOnly(null); }}
            className={`flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold ${tab === k ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
            {t(`tab.${k}`)}
            {c != null ? <span className={`rounded-full px-1.5 font-mono text-[11px] tabular-nums ${tab === k ? 'bg-white/20' : 'bg-sand'}`}>{c}</span> : null}
          </button>
        ))}
      </div>

      <div className="mt-4">
        {tab === 'ctl' ? <Control key={rod ?? ''} data={view} card={card} external={external} /> : tab === 'list' ? <ParkList key={rod ?? ''} data={view} card={card} /> : m === 'err' ? (
          <p role="alert" className="text-sm text-red-700">{t('matchFailed')}</p>
        ) : !mm ? <p className="text-sm text-muted">{t('matchLoading')}</p> : tab === 'match' ? (
          <Requests m={mm} card={card} only={only} clear={() => setOnly(null)} />
        ) : tab === 'back' ? (
          <Dests rows={mm.dests} card={card} show={showReqs} />
        ) : (
          <Stations rows={mm.stations} card={card} show={showReqs} idleDays={data.idleDays} />
        )}
      </div>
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
function Requests({ m, card, only, clear }: { m: Matches; card: string; only: { label: string; nos: string[] } | null; clear: () => void }) {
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
      <ul className="mt-3 space-y-2">
        {list.map((r) => {
          const chips: [string, number, string][] = [
            ['emptyHere', r.empty.here, 'bg-teal text-white'], ['emptyNear', r.empty.near, 'bg-teal-soft text-teal-ink'],
            ['comingHere', r.coming.here, 'bg-navy text-white'], ['comingNear', r.coming.near, 'bg-sand text-navy'],
          ];
          return (
            <li key={r.id} className={`${card} p-3`}>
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
function Dests({ rows, card, show }: { rows: DestRow[]; card: string; show: (label: string, nos: string[]) => void }) {
  const t = useTranslations('fleet');
  if (!rows.length) return <p className="rounded-xl bg-sand p-3 text-sm text-muted">{t('backEmpty')}</p>;
  return (
    <div>
      <p className="text-sm text-muted">{t('backLead')}</p>
      <ul className="mt-3 space-y-2">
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
function Stations({ rows, card, show, idleDays }: { rows: StationRow[]; card: string; show: (label: string, nos: string[]) => void; idleDays: number }) {
  const t = useTranslations('fleet');
  const lang = useLang();
  if (!rows.length) return <p className="rounded-xl bg-sand p-3 text-sm text-muted">{t('emptyNone')}</p>;
  const typeName = (k: string) => (k === 'OTHER' ? t('typeOther') : LISTING_LABELS[lang].wagonType[k as WagonType] ?? k);
  return (
    <div>
      <p className="text-sm text-muted">{t('emptyLead')}</p>
      <ul className="mt-3 space-y-2">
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
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Park ro'yxati: har vagon qayerda, holati, poyezd tarkibi bayroqlar bilan. */
function ParkList({ data, card, issue }: { data: Park; card: string; issue?: FleetIssue }) {
  const t = useTranslations('fleet');
  const [f, setF] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(null);
  const [trains, setTrains] = useState<Record<string, Train | 'busy' | 'err'>>({});

  const ref = data.park.ref || Date.now();
  const ws = useMemo(() => (issue
    ? data.park.wagons.filter((w) => fleetIssuesOf(w, ref).includes(issue)).sort((a, b) => (opDays(b, ref) ?? 0) - (opDays(a, ref) ?? 0))
    : data.park.wagons), [data, issue, ref]);
  const idleDays = data.idleDays;
  const list = useMemo(() => {
    const k = key(q);
    const idle = (w: Wagon) => !w.loaded && !w.train && (w.idleDays ?? 0) >= idleDays;
    return ws.filter((w) => (f === 'all' || (f === 'loaded' ? w.loaded : f === 'empty' ? !w.loaded : f === 'inTrain' ? !!w.train : idle(w)))
      && (!k || w.no.includes(k) || key(w.station).includes(k) || key(w.dest).includes(k)));
  }, [ws, f, q, idleDays]);
  const isIdle = (w: Wagon) => !w.loaded && !w.train && (w.idleDays ?? 0) >= idleDays;

  function toggleTrain(w: Wagon) {
    const id = `${w.no}:${w.train}`;
    setOpen(open === id ? null : id);
    if (trains[w.train] && trains[w.train] !== 'err') return;
    setTrains((p) => ({ ...p, [w.train]: 'busy' }));
    api<Train>(`/fleet/train/${encodeURIComponent(w.train)}`)
      .then((tr) => setTrains((p) => ({ ...p, [w.train]: tr })))
      .catch(() => setTrains((p) => ({ ...p, [w.train]: 'err' })));
  }

  const idleN = ws.filter(isIdle).length;
  const mine = key(data.park.company);
  const FILTERS: Filter[] = ['all', 'loaded', 'empty', 'inTrain', 'idle'];

  return (
    <div>
      {idleN && !issue ? (
        <button type="button" onClick={() => { setF('idle'); setShown(PAGE); }} className="w-full rounded-xl border border-amber/40 bg-amber-soft p-3 text-left text-sm text-amber-ink">
          {t('idleBanner', { n: idleN, days: idleDays })}
        </button>
      ) : null}

      <label className="relative mt-3 block">
        <MagnifyingGlassIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder={t('searchPh')} aria-label={t('searchPh')}
          className="min-h-11 w-full rounded-full border border-line bg-white pl-9 pr-4 text-sm" />
      </label>

      <div className={`no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 ${issue ? 'hidden' : ''}`}>
        {FILTERS.map((x) => (
          <button key={x} type="button" onClick={() => { setF(x); setShown(PAGE); }} aria-pressed={f === x}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold ${f === x ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
            {t(`filter.${x}`, { days: idleDays })}
          </button>
        ))}
      </div>

      {list.length === 0 ? <p className="mt-4 text-sm text-muted">{t('empty')}</p> : null}
      <ul className="mt-3 space-y-2">
        {list.slice(0, shown).map((w) => {
          const id = `${w.no}:${w.train}`;
          const tr = w.train ? trains[w.train] : undefined;
          return (
            <li key={w.no} className={`${card} p-3`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold tabular-nums">{w.no}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${w.loaded ? 'bg-teal text-white' : 'bg-line text-ink'}`}>{t(`state.${w.loaded ? 'loaded' : 'empty'}`)}</span>
                {w.rod ? <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold">{w.rod}</span> : null}
                {isIdle(w) ? <span className="ml-auto rounded-full bg-amber-soft px-2 py-0.5 text-[11px] font-semibold text-amber-ink">{t('idle', { n: Math.floor(w.idleDays ?? 0) })}</span> : null}
              </div>
              {/* Bo'sh vagonda spravka manzilni ko'pincha turgan stansiyasining o'zi deb yozadi: "Айритом → Айритом" shovqin */}
              <p className="mt-1 text-sm"><b>{w.station || '-'}</b>{w.dest && key(w.dest) !== key(w.station) ? <span className="text-muted"> → {w.dest}</span> : null}</p>
              <OpLine w={w} refAt={ref} />
              {w.loaded && (w.cargo || w.from) ? (
                <p className="text-xs text-muted">{[w.cargo, w.from ? t('from', { from: w.from }) : ''].filter(Boolean).join(' · ')}</p>
              ) : null}
              {w.train ? (
                <>
                  <button type="button" onClick={() => toggleTrain(w)} aria-expanded={open === id}
                    className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-sand px-3 py-2 text-left text-sm">
                    <TrainIcon size={18} weight="duotone" className="shrink-0 text-teal" aria-hidden="true" />
                    <span className="min-w-0 flex-1"><b>{t('train', { ix: w.train })}</b> <span className="text-muted">· {t('trainSize', { n: w.trainSize })}</span></span>
                    {open === id ? <CaretUpIcon size={16} aria-hidden="true" /> : <CaretDownIcon size={16} aria-hidden="true" />}
                  </button>
                  {open === id ? (
                    tr === 'busy' || !tr ? <p className="mt-2 text-xs text-muted">{t('trainLoading')}</p>
                      : tr === 'err' ? <p className="mt-2 text-xs text-red-700">{t('trainFailed')}</p>
                        : (
                          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
                            {tr.wagons.map((x) => {
                              const own = key(x.company) === mine;
                              return (
                                <li key={x.no} className={`flex items-center gap-2 px-3 py-2 text-xs ${own ? 'bg-teal-soft' : ''}`}>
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
        })}
      </ul>
      {list.length > shown ? (
        <button type="button" onClick={() => setShown((s) => s + PAGE)} className="mt-3 min-h-11 w-full rounded-full border border-line bg-white text-sm font-semibold">
          {t('more', { n: list.length - shown })}
        </button>
      ) : null}
    </div>
  );
}

/** Oxirgi operatsiya o'zbekchada, vaqti va shundan beri necha sutka; nazorat belgilari. */
function OpLine({ w, refAt }: { w: Wagon; refAt: number }) {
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

/**
 * Nazorat: operator har kuni ko'radigan muammolar. Toifa bosilsa shu vagonlar ro'yxati (eng uzoq turgani oldinda).
 * Excel: saytda yuklab olinadi, Mini App da Telegram chatga fayl bo'lib boradi.
 */
function Control({ data, card, external }: { data: Park; card: string; external?: boolean }) {
  const t = useTranslations('fleet');
  const [open, setOpen] = useState<FleetIssue | null>(null);
  const [xls, setXls] = useState<'idle' | 'busy' | 'sent' | 'err'>('idle');
  const ref = data.park.ref || Date.now();
  const counts = useMemo(() => {
    const c = Object.fromEntries(FLEET_ISSUES.map((k) => [k, 0])) as Record<FleetIssue, number>;
    for (const w of data.park.wagons) for (const k of fleetIssuesOf(w, ref)) c[k]++;
    return c;
  }, [data, ref]);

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

  if (open) {
    return (
      <div>
        <button type="button" onClick={() => setOpen(null)} className="mb-3 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-sand px-3 text-xs font-semibold">
          {t(`issue.${open}.title`)} · {counts[open]} <XIcon size={12} aria-hidden="true" />
        </button>
        <ParkList data={data} card={card} issue={open} />
      </div>
    );
  }
  return (
    <div>
      <button type="button" onClick={() => void excel()} disabled={xls === 'busy'}
        className={`${card} flex min-h-12 w-full items-center gap-3 px-3 text-left text-sm font-semibold disabled:opacity-60`}>
        <FileXlsIcon size={22} weight="duotone" className="shrink-0 text-teal" aria-hidden="true" />
        <span className="flex-1">{xls === 'sent' ? t('xlsSent') : xls === 'err' ? t('xlsFailed') : t(external ? 'xlsBot' : 'xlsDownload')}</span>
        <ArrowRightIcon size={16} aria-hidden="true" />
      </button>
      <ul className="mt-3 space-y-2">
        {FLEET_ISSUES.map((k) => (
          <li key={k}>
            <button type="button" disabled={!counts[k]} onClick={() => setOpen(k)}
              className={`${card} flex w-full items-center gap-3 p-3 text-left disabled:opacity-60`}>
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${counts[k] ? 'bg-amber-soft text-amber-ink' : 'bg-teal-soft text-teal-ink'}`}>
                {counts[k] ? <WarningIcon size={20} weight="duotone" aria-hidden="true" /> : <SealCheckIcon size={20} weight="duotone" aria-hidden="true" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{t(`issue.${k}.title`)}</span>
                <span className="block text-xs text-muted">{t(`issue.${k}.hint`, { n: (FLEET_LIMITS as Record<string, number>)[k] ?? 0 })}</span>
              </span>
              <span className="shrink-0 font-mono text-lg font-bold tabular-nums">{counts[k]}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted">{t('digestNote')}</p>
    </div>
  );
}

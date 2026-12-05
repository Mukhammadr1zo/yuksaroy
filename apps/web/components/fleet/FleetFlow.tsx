'use client';
/**
 * «Oqim» (faqat saytda): operator vagonlari qayerdan qayerga ketyapti. Egasi (2026-12-05): d-railway «Yuk turlari»
 * sahifasi kabi bo'lsin, "filtrlarning barchasi ishlasin", saytda tushunarli. Shuning uchun tuzilish o'sha sahifadek:
 *  1. Sarlavha: holat (yuklangan / bo'sh yurish / hammasi), manzil filtri va butun park bo'yicha qisqa qator.
 *  2. «Qayerda yuklangan»: jo'natish stansiyalari reytingi, ulushi chiziq bilan. Bosilsa shu stansiya tanlanadi.
 *  3. Tanlangan stansiya (yoki butun park): yuklari, Jami / Manzilda / Yo'lda / Chet elga, yuk turi kartalari
 *     (↓ manzilga yetganlari) va lenta (Sankey): MTU / davlat, guruh ochilsa stansiyalar. Lenta o'rniga xarita
 *     ham bor; «Hammasini ochish» va «To'liq ekranda».
 *  4. Yo'nalishlar jadvali.
 * Filtrlar vagon darajasida va birga ishlaydi (rod yuqoridagi tugmalarda); har ro'yxat qolgan filtrlar bo'yicha sanaladi.
 */
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { useTranslations } from 'next-intl';
import {
  CarIcon, CookieIcon, CornersInIcon, CornersOutIcon, CubeIcon, FlaskIcon, GasPumpIcon, GrainsIcon, HammerIcon, MapTrifoldIcon,
  MountainsIcon, PackageIcon, PlantIcon, StackIcon, TShirtIcon, TrainSimpleIcon, TreeIcon, XIcon, type IconProps,
} from '@phosphor-icons/react';
import { CARGO_GROUP_LABELS, RJU_LABELS, ROD_NAMES, cargoGroupOf, fleetFlows, stationKey, type CargoGroup, type FleetFlow, type FlowRow, type Rju } from '@yuksaroy/domain';
import { api } from '@/lib/api';
import { STYLE, UZ_BOUNDS, WORKER_URL } from '@/components/map/mapStyle';
import { useLang } from '@/components/kabinet/bits';
import { Flag } from './Flag';
import { WagonCard, type Wagon } from './WagonCard';

type Mode = 'loaded' | 'empty' | 'all';
type Places = { ll: Record<string, [number, number]>; rju: Record<string, string> };
const TEAL = '#077F84';
const GREY = '#8A94A6';
/** Bo'sh yurish rangi: yuklangan (TEAL) bilan aniq farq qilsin (egasi: "yukli bir rangda, bo'shi boshqa rangda"). */
const EMPTY = '#F08C00';
const PICK = '#FD7B03';
const NAVY = '#002352';
const AMBER = '#B45309';
const BLUE = '#1D4ED8';
const GREEN = '#0E7C6B';
const LIST = 25;
const ORIGINS = 6;
/** Xaritada koordinatasi bor eng katta yo'nalishlar: yuzlab chiziq bir-biriga o'ralib qoladi. Qolgani jadvalda. */
const MAP_TOP = 30;
/** Ochilgan guruhda shuncha stansiya, qolgani "boshqa N ta stansiya" bitta qatorda. */
const ST_TOP = 8;
const GROUP_COLOR: Record<string, string> = {
  TAS: '#1F5A9E', KOK: '#0F7C8A', KUN: '#5B4CE0', BUX: '#0E7C6B', KAR: '#7C3AED', TER: '#2563EB', UZ: '#3F6E8C',
};
const FOREIGN = '#D97706';
const colorOf = (g: string) => GROUP_COLOR[g] ?? (g === '?' ? GREY : FOREIGN);
const CG_ICON: Record<string, ComponentType<IconProps>> = {
  COAL: MountainsIcon, BUILDING: CubeIcon, OIL: GasPumpIcon, FERTILIZER: PlantIcon, GRAIN: GrainsIcon, METAL: HammerIcon, CHEMICAL: FlaskIcon,
  CONTAINER: PackageIcon, FOOD: CookieIcon, COTTON: TShirtIcon, TIMBER: TreeIcon, CARS: CarIcon, GENERAL: StackIcon,
};
const CG_COLOR: Record<string, string> = {
  COAL: '#334155', BUILDING: '#B91C1C', OIL: '#DC2626', FERTILIZER: '#15803D', GRAIN: '#CA8A04', METAL: '#475569', CHEMICAL: '#7C3AED',
  CONTAINER: '#0F7C8A', FOOD: '#EA580C', COTTON: '#0EA5E9', TIMBER: '#65A30D', CARS: '#1D4ED8', GENERAL: '#8A94A6',
};

let placesCache: Promise<Places> | null = null;
const loadPlaces = () => (placesCache ??= api<Places>('/fleet/places').catch((e) => { placesCache = null; throw e; }));

/** Manzil guruhi: xorij davlat kodi, O'zbekistonda MTU kodi; MTU topilmasa UZ, hech narsa ma'lum bo'lmasa '?'. */
function groupOf(f: FleetFlow, rju: Record<string, string>): string {
  if (f.country && f.country !== 'UZ') return f.country;
  return rju[stationKey(f.to)] ?? (f.country === 'UZ' ? 'UZ' : '?');
}
function wagonGroup(w: FlowRow, rju: Record<string, string>): string {
  if (w.destCountry && w.destCountry !== 'UZ') return w.destCountry;
  return rju[stationKey(w.dest)] ?? (w.destCountry === 'UZ' ? 'UZ' : '?');
}
/** Guruh bayrog'i: MTU -> O'zbekiston, davlat kodi -> o'sha davlat, noma'lum -> bo'sh (kulrang). */
const flagOf = (g: string) => (g in RJU_LABELS || g === 'UZ' ? 'UZ' : g === '?' ? '' : g);
const originOf = (w: FlowRow) => (w.loaded ? (w.from || w.station) : w.station);
const totals = (fs: FleetFlow[]) => fs.reduce((s, f) => ({
  wagons: s.wagons + f.wagons, inTrain: s.inTrain + f.inTrain, arrived: s.arrived + f.arrived,
  abroad: s.abroad + (f.country && f.country !== 'UZ' ? f.wagons : 0),
}), { wagons: 0, inTrain: 0, arrived: 0, abroad: 0 });

type Skip = 'origin' | 'cg' | 'rod' | 'dest' | null;

/** Kartalar oynasi uchun tanlov: manzil stansiyalari (va guruh / jo'natish / holat). */
type Pick = { title: string; flag: string; to: string[]; g?: string; from?: string; loaded?: boolean };

/** rod / setRod: FleetView dagi umumiy rod filtri (Nazorat va Ro'yxat bilan bir xil); Oqimda u rod kartalari bo'lib ko'rinadi. */
export function FleetFlowView({ wagons, card, refAt, idleDays, company, rod, setRod }: {
  wagons: Wagon[]; card: string; refAt: number; idleDays: number; company: string; rod: string | null; setRod: (r: string | null) => void;
}) {
  const t = useTranslations('fleet.flow');
  const tf = useTranslations('fleet');
  const lang = useLang();
  const [places, setPlaces] = useState<Places | null>(null);
  const [mode, setMode] = useState<Mode>('loaded');
  const [origin, setOrigin] = useState('');
  const [cg, setCg] = useState('');
  const [dest, setDest] = useState('');
  const [sel, setSel] = useState<number | null>(null);
  const [shown, setShown] = useState(LIST);
  const [allOrigins, setAllOrigins] = useState(false);
  const [view, setView] = useState<'band' | 'map'>('band');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [full, setFull] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState<Pick | null>(null);

  useEffect(() => { loadPlaces().then(setPlaces).catch(() => setPlaces({ ll: {}, rju: {} })); }, []);
  useEffect(() => {
    // Brauzer to'liq ekrandan chiqsa (Esc), panel ham oddiy holatga qaytadi
    const on = () => { if (!document.fullscreenElement) setFull(false); };
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const rju = places?.rju ?? {};
  const ll = places?.ll ?? {};
  /** Manzil davlati: spravkadagi davlat, bo'lmasa stansiya O'zbekiston MTU sida bo'lsa UZ. */
  const destFlag = (f: FleetFlow) => (f.country || (rju[stationKey(f.to)] ? 'UZ' : ''));
  const gName = (g: string) => (g === '?' ? t('otherDest') : gName0(g));
  const gName0 = (g: string) => (g in RJU_LABELS ? t('mtu', { name: RJU_LABELS[g as Rju] }) : t(`cty.${['UZ', 'KZ', 'KG', 'TJ', 'TM', 'AF', 'RU'].includes(g) ? g : 'X'}`));
  const cgName = (g: string) => CARGO_GROUP_LABELS[lang][g as CargoGroup] ?? g;

  // Vagon -> yuk guruhi bir marta (yuzlab nom, minglab vagon)
  const cgOf = useMemo(() => { const m = new Map<string, string>(); return (w: FlowRow) => { const k = w.cargo; let g = m.get(k); if (!g) { g = cargoGroupOf(k); m.set(k, g); } return g; }; }, []);
  const isOn = (w: Wagon, skip: Skip) => {
    // fleetFlows bilan bir xil to'plam: jo'natish va manzil ma'lum, bir xil emas (aks holda kartalar Jami bilan mos kelmaydi)
    const fk = stationKey(originOf(w));
    const tk = stationKey(w.dest);
    if (!fk || !tk || fk === tk) return false;
    if (mode !== 'all' && w.loaded !== (mode === 'loaded')) return false;
    if (skip !== 'origin' && origin && stationKey(originOf(w)) !== origin) return false;
    if (skip !== 'cg' && cg && !(w.loaded && cgOf(w) === cg)) return false;
    if (skip !== 'rod' && rod && w.rod !== rod) return false;
    if (skip !== 'dest' && dest && wagonGroup(w, rju) !== dest) return false;
    return true;
  };
  const deps = [wagons, mode, origin, cg, rod, dest, places] as const;

  const data = useMemo(() => {
    const parkFlows = fleetFlows(wagons.filter((w) => w.dest && (!rod || w.rod === rod) && (mode === 'all' || w.loaded === (mode === 'loaded'))));
    // Reyting: qolgan filtrlar bo'yicha (stansiya filtrisiz)
    const om = new Map<string, { name: string; n: number }>();
    for (const w of wagons) {
      if (!isOn(w, 'origin')) continue;
      const n = originOf(w);
      const k = stationKey(n);
      if (!k) continue;
      const r = om.get(k) ?? { name: n, n: 0 };
      r.n++;
      om.set(k, r);
    }
    const origins = [...om.entries()].sort((a, b) => b[1].n - a[1].n);
    // Yuk turi kartalari: yuk filtrisiz
    const cm = new Map<string, { n: number; arrived: number }>();
    let cAll = 0;
    let cArr = 0;
    for (const w of wagons) {
      if (!isOn(w, 'cg') || !w.loaded) continue;
      const g = cgOf(w);
      const r = cm.get(g) ?? { n: 0, arrived: 0 };
      const arr = stationKey(w.station) === stationKey(w.dest) ? 1 : 0;
      r.n++; r.arrived += arr; cAll++; cArr += arr;
      cm.set(g, r);
    }
    const cargos = [...cm.entries()].sort((a, b) => b[1].n - a[1].n);
    // Rod kartalari: rod filtrisiz; rodi noma'lum vagon sanalmaydi
    const rm = new Map<string, { n: number; arrived: number }>();
    let rAll = 0;
    let rArr = 0;
    for (const w of wagons) {
      if (!isOn(w, 'rod')) continue;
      const arr = stationKey(w.station) === stationKey(w.dest) ? 1 : 0;
      rAll++; rArr += arr;
      if (!w.rod) continue;
      const r = rm.get(w.rod) ?? { n: 0, arrived: 0 };
      r.n++; r.arrived += arr;
      rm.set(w.rod, r);
    }
    const rods = [...rm.entries()].sort((a, b) => b[1].n - a[1].n);
    const dm = new Map<string, number>();
    for (const w of wagons) if (isOn(w, 'dest')) { const g = wagonGroup(w, rju); dm.set(g, (dm.get(g) ?? 0) + 1); }
    const dests = [...dm.entries()].sort((a, b) => b[1] - a[1]);
    const flows = fleetFlows(wagons.filter((w) => isOn(w, null)));
    // Yo'nalish bo'yicha vagon rodlari (jadvalda "Rod" ustuni): kalit fleetFlows dagi bilan bir xil
    const rb = new Map<string, Map<string, number>>();
    for (const w of wagons) {
      if (!w.rod || !isOn(w, null)) continue;
      const k = `${w.loaded ? 1 : 0}|${stationKey(originOf(w))}|${stationKey(w.dest)}`;
      const m = rb.get(k) ?? new Map<string, number>();
      m.set(w.rod, (m.get(w.rod) ?? 0) + 1);
      rb.set(k, m);
    }
    const rodsOf = (f: FleetFlow): [string, number][] => [...(rb.get(`${f.loaded ? 1 : 0}|${stationKey(f.from)}|${stationKey(f.to)}`) ?? new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]);
    return { park: totals(parkFlows), origins, cargos, cAll, cArr, rods, rAll, rArr, dests, flows, rodsOf };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const { flows, origins, cargos } = data;
  const sum = totals(flows);
  const oTotal = origins.reduce((a, [, o]) => a + o.n, 0);
  const originName = origin ? (origins.find(([k]) => k === origin)?.[1].name ?? origin) : t('allOrigins');
  const offMap = places ? flows.filter((f) => !ll[stationKey(f.from)] || !ll[stationKey(f.to)]).length : 0;
  const pick = (i: number | null) => setSel(sel === i ? null : i);
  const routeCards = (f: FleetFlow) => setCards({ title: `${f.from} → ${f.to}`, flag: destFlag(f), to: [stationKey(f.to)], from: stationKey(f.from), loaded: f.loaded });
  // Tanlangan manzil vagonlari: hozirgi filtrlar ichida (rod, holat, jo'natish, yuk, manzil guruhi)
  const cardWs = cards ? wagons.filter((w) => isOn(w, null) && cards.to.includes(stationKey(w.dest)) && (!cards.g || wagonGroup(w, rju) === cards.g)
    && (!cards.from || stationKey(originOf(w)) === cards.from) && (cards.loaded == null || w.loaded === cards.loaded)) : [];
  const reset = (fn: () => void) => { fn(); setSel(null); setShown(LIST); setOpen(new Set()); };
  const groupsNow = useMemo(() => [...new Set(flows.map((f) => groupOf(f, rju)))], [flows, rju]);
  const allOpen = groupsNow.length > 0 && groupsNow.every((g) => open.has(g));
  /**
   * To'liq ekran: panel butun oynani egallaydi (CSS, har brauzerda va ilova oynasida ishlaydi), imkon bo'lsa brauzer
   * ham to'liq ekranga o'tadi. Esc yoki tugma qaytaradi.
   */
  const toggleFull = () => {
    if (full) {
      setFull(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      return;
    }
    setFull(true);
    document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  useEffect(() => {
    if (!full) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape' && !cards) setFull(false); };
    document.addEventListener('keydown', on);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', on); document.body.style.overflow = prev; };
  }, [full, cards]);
  const seg = (on: boolean) => `min-h-9 rounded-full px-3 text-xs font-semibold ${on ? 'bg-navy text-white' : 'text-ink'}`;
  const cargoLine = cargos.slice(0, 6).map(([g, c]) => `${cgName(g)} ${c.n}`).join(' · ');

  return (
    <div className="space-y-3">
      {/* 1. Sarlavha va umumiy qator */}
      <div className={`${card} p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg font-bold">{t('title')}</h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <div role="group" aria-label={t('title')} className="flex gap-1 rounded-full bg-sand p-1">
              {(['loaded', 'empty', 'all'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={mode === m} className={seg(mode === m)}
                  onClick={() => reset(() => { setMode(m); if (m === 'empty') setCg(''); })}>{t(`mode.${m}`)}</button>
              ))}
            </div>
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          {t.rich('summary', { n: data.park.wagons, a: data.park.arrived, b: data.park.inTrain, c: data.park.abroad, b1: (x) => <b className="text-ink">{x}</b> })}
        </p>
        {/* Manzil: MTU / davlat tugmalari bayroq bilan (oldingi ro'yxat o'rniga; Windows select ichida bayroq ko'rsatmaydi) */}
        {data.dests.length > 1 || dest ? (
          <div className="no-scrollbar -mx-1 mt-3 flex items-center gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t('fDest')}>
            <span className="shrink-0 pr-1 text-xs font-semibold uppercase tracking-wide text-muted">{t('fDest')}</span>
            {([['', data.dests.reduce((a, [, n]) => a + n, 0)] as [string, number], ...data.dests]).map(([k, n]) => {
              const on = dest === k;
              return (
                <button key={k || 'all'} type="button" aria-pressed={on} onClick={() => reset(() => setDest(on ? '' : k))}
                  className={`flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${on ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink hover:border-navy/40'}`}>
                  {k ? <Flag c={flagOf(k)} /> : null}
                  <span>{k ? gName(k) : t('any')}</span>
                  <span className={`font-mono ${on ? 'text-white/70' : 'text-muted'}`}>{n}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* 2. Qayerda yuklangan: jo'natish stansiyalari reytingi */}
      <div className={`${card} p-4`}>
        <div className="flex flex-wrap items-baseline gap-2">
          <h3 className="font-display text-base font-bold">{t(mode === 'loaded' ? 'originLoaded' : 'originFrom')}</h3>
          <span className="ml-auto text-xs text-muted">{t('originMeta', { st: origins.length, n: oTotal })}</span>
        </div>
        {origins.length === 0 ? <p className="mt-3 rounded-xl bg-sand p-3 text-sm text-muted">{t('none')}</p> : (
          <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(allOrigins ? origins : origins.slice(0, ORIGINS)).map(([k, o], i) => {
              const on = origin === k;
              const pct = Math.round((o.n / Math.max(1, oTotal)) * 100);
              return (
                <li key={k}>
                  <button type="button" aria-pressed={on} onClick={() => reset(() => setOrigin(on ? '' : k))}
                    className={`w-full rounded-xl border-2 px-3 pb-2 pt-2 text-left ${on ? 'border-navy bg-navy/5' : 'border-line bg-white hover:border-navy/40'}`}>
                    <span className="flex items-baseline gap-2 text-sm">
                      <span className="text-xs text-muted">{i + 1}.</span>
                      <b className="min-w-0 flex-1 truncate">{o.name}</b>
                      <b className="font-mono tabular-nums">{o.n}</b>
                      <span className="w-9 text-right text-xs text-muted">{pct}%</span>
                    </span>
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sand"><span className="block h-full rounded-full bg-navy" style={{ width: `${Math.max(2, pct)}%` }} /></span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {origins.length > ORIGINS ? (
          <button type="button" onClick={() => setAllOrigins(!allOrigins)} className="mt-2 min-h-9 rounded-full px-3 text-xs font-semibold text-teal-ink">
            {allOrigins ? t('showLess') : t('showAll', { n: origins.length })}
          </button>
        ) : null}
      </div>

      {/* 3. Tanlangan stansiya yoki butun park: sonlar, yuk turlari, lenta */}
      <div ref={panel} className={full ? 'fixed inset-0 z-40 overflow-auto bg-white p-6' : `${card} p-4`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="flex items-center gap-2 font-display text-xl font-bold">{origin && rju[origin] ? <Flag c="UZ" /> : null}{originName}</h3>
          {origin ? (
            <button type="button" onClick={() => reset(() => setOrigin(''))} aria-label={t('clearOrigin')} title={t('clearOrigin')}
              className="ml-auto flex h-9 w-9 items-center justify-center rounded-full hover:bg-sand"><XIcon size={16} aria-hidden="true" /></button>
          ) : null}
        </div>
        {cargoLine ? <p className="mt-0.5 text-xs text-muted">{t(origin ? 'loadedHere' : 'parkCargo')} · {cargoLine}</p> : null}
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([['total', sum.wagons, NAVY], ['arrived', sum.arrived, GREEN], ['moving', sum.inTrain, BLUE], ['abroad', sum.abroad, AMBER]] as const).map(([k, v, c]) => {
            const pct = Math.round((v / Math.max(1, sum.wagons)) * 100);
            return (
              <div key={k} className="relative overflow-hidden rounded-2xl border border-line bg-white px-4 pb-3 pt-3">
                <span className="absolute inset-y-0 left-0 w-1" style={{ background: c }} />
                <dt className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">
                  {t(`kpi.${k}`)}{k !== 'total' ? <span className="font-mono normal-case tracking-normal">{pct}%</span> : null}
                </dt>
                <dd className="mt-1 font-mono text-[28px] font-bold leading-none tabular-nums" style={{ color: k === 'total' ? undefined : c }}>{v.toLocaleString('ru-RU')}</dd>
                <span className="mt-2.5 block h-1 overflow-hidden rounded-full bg-sand"><span className="block h-full rounded-full" style={{ width: `${Math.max(v ? 2 : 0, pct)}%`, background: c }} /></span>
              </div>
            );
          })}
        </dl>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <p className="font-display text-base font-bold">{t('flowHead', { from: originName })}</p>
            <p className="text-xs text-muted">{t('flowHint')}</p>
          </div>
          <div className="flex gap-1 rounded-full bg-sand p-1">
            {(['band', 'map'] as const).map((v) => (
              <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={`flex items-center gap-1 ${seg(view === v)}`}>
                {v === 'map' ? <MapTrifoldIcon size={14} aria-hidden="true" /> : null}{t(v === 'map' ? 'viewMap' : 'viewBand')}
              </button>
            ))}
          </div>
          {view === 'band' ? (
            <button type="button" onClick={() => setOpen(allOpen ? new Set() : new Set(groupsNow))} className="min-h-9 rounded-full border border-line bg-white px-3 text-xs font-semibold">
              {t(allOpen ? 'collapseAll' : 'expandAll')}
            </button>
          ) : null}
          <button type="button" onClick={toggleFull} className="flex min-h-9 items-center gap-1 rounded-full bg-navy px-3 text-xs font-semibold text-white">
            {full ? <CornersInIcon size={14} aria-hidden="true" /> : <CornersOutIcon size={14} aria-hidden="true" />}{t(full ? 'exitFull' : 'fullscreen')}
          </button>
        </div>

        {data.rods.length ? (
          <div className="mt-3">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('rodRow')}</p>
            <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label={t('rodRow')}>
              {([['', { n: data.rAll, arrived: data.rArr }] as [string, { n: number; arrived: number }], ...data.rods]).map(([r, c]) => {
                const on = (rod ?? '') === r;
                return (
                  <button key={r || 'all'} type="button" aria-pressed={on} onClick={() => reset(() => setRod(on || !r ? null : r))}
                    className={`relative flex min-w-[140px] shrink-0 items-center gap-2.5 overflow-hidden rounded-xl border px-3 pb-2.5 pt-2 text-left ${on ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
                    <span className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded-lg px-1.5 font-mono text-xs font-bold ${on ? 'bg-white/15 text-white' : 'bg-sand text-navy'}`}>{r || <TrainSimpleIcon size={18} weight="duotone" aria-hidden="true" />}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold">{r ? (ROD_NAMES[r]?.[lang] ?? r) : t('allRods')}</span>
                      <span className="block text-sm"><b className="font-mono tabular-nums">{c.n}</b> <span className="text-xs opacity-70">{t('vagShort')}</span>
                        {c.arrived ? <b className="ml-1 text-xs" style={{ color: on ? '#FCD34D' : AMBER }}>↓{c.arrived}</b> : null}</span>
                    </span>
                    <span className="absolute bottom-0 left-0 h-1" style={{ width: `${Math.max(4, (c.n / Math.max(1, data.rAll)) * 100)}%`, background: on ? '#fff' : NAVY }} />
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {mode !== 'empty' && cargos.length ? (
          <div className="mt-3">
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{t('cargoRow')}</p>
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {([['', { n: data.cAll, arrived: data.cArr }] as [string, { n: number; arrived: number }], ...cargos]).map(([g, c]) => {
              const on = cg === g;
              const Icon = g ? (CG_ICON[g] ?? StackIcon) : StackIcon;
              const col = g ? (CG_COLOR[g] ?? GREY) : NAVY;
              return (
                <button key={g || 'all'} type="button" aria-pressed={on} onClick={() => reset(() => setCg(on && g ? '' : g))}
                  className={`relative flex min-w-[150px] shrink-0 items-center gap-2.5 overflow-hidden rounded-xl border px-3 pb-2.5 pt-2 text-left ${on ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${on ? 'bg-white/15' : 'bg-sand'}`} style={{ color: on ? '#fff' : col }}><Icon size={18} weight="duotone" aria-hidden="true" /></span>
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold">{g ? cgName(g) : t('allCargo')}</span>
                    <span className="block text-sm"><b className="font-mono tabular-nums">{c.n}</b> <span className="text-xs opacity-70">{t('vagShort')}</span>
                      {c.arrived ? <b className="ml-1 text-xs" style={{ color: on ? '#FCD34D' : AMBER }}>↓{c.arrived}</b> : null}</span>
                  </span>
                  <span className="absolute bottom-0 left-0 h-1" style={{ width: `${Math.max(4, (c.n / Math.max(1, data.cAll)) * 100)}%`, background: on ? '#fff' : col }} />
                </button>
              );
            })}
          </div>
          </div>
        ) : null}

        <div className="mt-3">
          {flows.length === 0 ? <p className="rounded-xl bg-sand p-3 text-sm text-muted">{t('none')}</p> : view === 'map' ? (
            <>
              <FlowMap flows={flows} ll={ll} ready={!!places} sel={sel} onSel={pick} label={t('mapLabel')} />
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span className="inline-flex items-center gap-1"><span className="h-1 w-5 rounded" style={{ background: TEAL }} />{t('legend.loaded')}</span>
                <span className="inline-flex items-center gap-1"><span className="h-0 w-5 border-t-2 border-dashed" style={{ borderColor: EMPTY }} />{t('legend.empty')}</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: NAVY }} />{t('legend.now')}</span>
              </div>
              {flows.length - offMap > MAP_TOP ? <p className="mt-1 text-xs text-muted">{t('mapTop', { n: MAP_TOP })}</p> : null}
              {offMap ? <p className="mt-1 text-xs text-muted">{t('offMap', { n: offMap })}</p> : null}
            </>
          ) : (
            <Sankey flows={flows} rju={rju} origin={originName} total={sum.wagons} gName={gName} t={t} open={open} setOpen={setOpen}
              onStation={(g, st) => setCards({ title: st.name, flag: st.country, to: st.keys, g })} />
          )}
        </div>
        {/* Panel ichida: "To'liq ekranda" rejimida ham kartalar ko'rinadi */}
        {cards ? <CardsDrawer pick={cards} wagons={cardWs} onClose={() => setCards(null)} refAt={refAt} idleDays={idleDays} company={company} t={t}
          flagFor={(w) => w.destCountry || (rju[stationKey(w.dest)] ? 'UZ' : cards.flag)} /> : null}
      </div>

      {/* 4. Yo'nalishlar */}
      {flows.length ? (
        <div className={`${card} overflow-hidden`}>
          <h3 className="px-4 pb-2 pt-4 font-display text-base font-bold">{t('routes', { n: flows.length })}</h3>
          <table className="hidden w-full text-sm lg:table">
            <thead className="border-y border-line bg-sand/60 text-left text-xs text-muted">
              <tr>
                <th className="px-4 py-2 font-semibold">{t('colRoute')}</th>
                <th className="px-2 py-2 font-semibold">{t('colGroup')}</th>
                <th className="px-2 py-2 font-semibold">{t('colRod')}</th>
                <th className="px-2 py-2 font-semibold">{t('colCargo')}</th>
                <th className="px-2 py-2 text-right font-semibold">{t('kpi.wagons')}</th>
                <th className="whitespace-nowrap px-2 py-2 text-right font-semibold">{t('kpi.moving')}</th>
                <th className="whitespace-nowrap px-4 py-2 text-right font-semibold">{t('kpi.arrived')}</th>
              </tr>
            </thead>
            <tbody>
              {flows.slice(0, shown).map((f, i) => (
                <FlowTr key={`${f.loaded}|${f.from}|${f.to}`} f={f} open={sel === i} onClick={() => pick(i)} group={groupOf(f, rju) === '?' ? '' : gName(groupOf(f, rju))} flag={destFlag(f)} rods={data.rodsOf(f)} lang={lang} t={t} onCards={() => routeCards(f)} />
              ))}
            </tbody>
          </table>
          <ul className="space-y-2 px-3 pb-3 lg:hidden">
            {flows.slice(0, shown).map((f, i) => (
              <li key={`${f.loaded}|${f.from}|${f.to}`} className="overflow-hidden rounded-xl border border-line">
                <button type="button" onClick={() => pick(i)} aria-expanded={sel === i} className="flex w-full items-center gap-3 p-3 text-left">
                  <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: sel === i ? PICK : f.loaded ? TEAL : EMPTY }} />
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold"><span className="truncate">{f.from}</span> <span className="text-muted">→</span> {destFlag(f) ? <Flag c={destFlag(f)} /> : null} <span className="truncate">{f.to}</span></span>
                    <span className="block text-xs text-muted">{[groupOf(f, rju) === '?' ? '' : gName(groupOf(f, rju)), data.rodsOf(f).map(([r, n]) => `${r} ${n}`).join(', '), f.inTrain ? t('inTrain', { n: f.inTrain }) : '', f.arrived ? t('arrived', { n: f.arrived }) : ''].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="shrink-0 font-mono text-sm font-bold tabular-nums">{tf('wagonsN', { n: f.wagons })}</span>
                </button>
                {sel === i ? <FlowDetail f={f} t={t} onCards={() => routeCards(f)} /> : null}
              </li>
            ))}
          </ul>
          {flows.length > shown ? (
            <div className="px-3 pb-3">
              <button type="button" onClick={() => setShown((s) => s + LIST)} className="min-h-11 w-full rounded-full border border-line bg-white text-sm font-semibold">{t('more', { n: flows.length - shown })}</button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Yo'nalish tafsiloti: yuk, hozir qayerda, vagon raqamlari. */
function FlowDetail({ f, t, onCards }: { f: FleetFlow; t: Tr; onCards: () => void }) {
  return (
    <div className="space-y-1.5 border-t border-line bg-sand/40 px-4 pb-3 pt-2 text-xs">
      {f.cargo.length ? <p><b>{t('cargo')}</b> {f.cargo.slice(0, 4).map(([c, n]) => `${c} ${n}`).join(', ')}</p> : null}
      <p><b>{t('now')}</b> {f.now.slice(0, 6).map(([s, n]) => `${s} ${n}`).join(', ')}</p>
      <p className="font-mono leading-relaxed text-muted">{f.nos.slice(0, 80).join(' ')}{f.nos.length > 80 ? ' ...' : ''}</p>
      <button type="button" onClick={onCards} className="mt-1 min-h-9 rounded-full bg-navy px-4 text-xs font-semibold text-white">{t('cards', { n: f.wagons })}</button>
    </div>
  );
}

function FlowTr({ f, open, onClick, group, flag, rods, lang, t, onCards }: {
  f: FleetFlow; open: boolean; onClick: () => void; group: string; flag: string; rods: [string, number][]; lang: 'uz' | 'ru' | 'en'; t: Tr; onCards: () => void;
}) {
  return (
    <>
      <tr onClick={onClick} className={`cursor-pointer border-b border-line hover:bg-sand/50 ${open ? 'bg-sand/50' : ''}`}>
        <td className="px-4 py-2.5">
          <button type="button" aria-expanded={open} onClick={(e) => { e.stopPropagation(); onClick(); }} className="flex items-center gap-2 whitespace-nowrap text-left font-semibold">
            <span className="h-5 w-1 shrink-0 rounded-full" style={{ background: open ? PICK : f.loaded ? TEAL : EMPTY }} />
            {f.from} <span className="text-muted">→</span> {flag ? <Flag c={flag} /> : null} {f.to}
          </button>
        </td>
        <td className="whitespace-nowrap px-2 py-2.5 text-muted">{group ? <span className="inline-flex items-center gap-1.5">{flag ? <Flag c={flag} /> : null}{group}</span> : '-'}</td>
        <td className="px-2 py-2.5">
          {rods.length ? (
            <span className="flex flex-wrap gap-1">
              {rods.slice(0, 3).map(([r, n]) => (
                <span key={r} title={ROD_NAMES[r]?.[lang] ?? r} className="whitespace-nowrap rounded-md bg-sand px-1.5 py-0.5 font-mono text-[11px] font-semibold">{r} <span className="text-muted">{n}</span></span>
              ))}
              {rods.length > 3 ? <span className="text-[11px] text-muted">+{rods.length - 3}</span> : null}
            </span>
          ) : <span className="text-muted">-</span>}
        </td>
        <td className="max-w-[220px] truncate px-2 py-2.5 text-muted">{f.cargo.map(([c]) => c).slice(0, 2).join(', ') || '-'}</td>
        <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums">{f.wagons}</td>
        <td className="px-2 py-2.5 text-right font-mono tabular-nums">{f.inTrain || '-'}</td>
        <td className="px-4 py-2.5 text-right font-mono tabular-nums" style={{ color: f.arrived ? AMBER : undefined }}>{f.arrived ? `↓${f.arrived}` : '-'}</td>
      </tr>
      {open ? <tr><td colSpan={7} className="p-0"><FlowDetail f={f} t={t} onCards={onCards} /></td></tr> : null}
    </>
  );
}

type Tr = ReturnType<typeof useTranslations<'fleet.flow'>>;
type St = { name: string; n: number; nL: number; arrived: number; country: string; keys: string[]; rest?: number };
type Grp = { g: string; n: number; nL: number; arrived: number; st: St[]; stations: number };

/**
 * Haqiqiy Sankey: lenta qalinligi vagon soniga teng (bitta masshtab k). Chapda jo'natish ustuni, o'rtada MTU / davlat
 * tugunlari, guruh ochilsa tugundan stansiyalarga. Lentalar to'ldirilgan shakl (yo'g'on chiziq emas), chapdan o'ngga
 * gradient; sichqoncha guruh ustida bo'lsa qolganlari xiralashadi. Yozuvlar HTML (tanlanadi, bosiladi), shakllar SVG.
 */
function Sankey({ flows, rju, origin, total, gName, t, open, setOpen, onStation }: {
  flows: FleetFlow[]; rju: Record<string, string>; origin: string; total: number; gName: (g: string) => string; t: Tr;
  open: Set<string>; setOpen: (fn: (p: Set<string>) => Set<string>) => void; onStation: (g: string, s: St) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  const [hov, setHov] = useState<string | null>(null);
  // "yana N stansiya" bosilsa guruhda 20 tadan ko'proq stansiya ochiladi
  const [lim, setLim] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const groups = useMemo<Grp[]>(() => {
    const m = new Map<string, { n: number; nL: number; arrived: number; st: Map<string, St> }>();
    for (const f of flows) {
      const g = groupOf(f, rju);
      const r = m.get(g) ?? { n: 0, nL: 0, arrived: 0, st: new Map() };
      r.n += f.wagons;
      if (f.loaded) r.nL += f.wagons;
      r.arrived += f.arrived;
      const k = stationKey(f.to);
      const s = r.st.get(k) ?? { name: f.to, n: 0, nL: 0, arrived: 0, country: f.country || (g in RJU_LABELS || g === 'UZ' ? 'UZ' : g === '?' ? '' : g), keys: [k] };
      s.n += f.wagons;
      if (f.loaded) s.nL += f.wagons;
      s.arrived += f.arrived;
      r.st.set(k, s);
      m.set(g, r);
    }
    return [...m.entries()].sort((a, b) => Number(a[0] === '?') - Number(b[0] === '?') || b[1].n - a[1].n).map(([g, r]) => {
      const all = [...r.st.values()].sort((a, b) => b.n - a.n);
      const top = lim[g] ?? ST_TOP;
      const st = all.slice(0, top);
      const rest = all.slice(top);
      if (rest.length) st.push({ name: t('otherSt', { n: rest.length }), n: rest.reduce((a, s) => a + s.n, 0), nL: rest.reduce((a, s) => a + s.nL, 0), arrived: rest.reduce((a, s) => a + s.arrived, 0), country: '', keys: rest.flatMap((s) => s.keys), rest: rest.length });
      return { g, n: r.n, nL: r.nL, arrived: r.arrived, st, stations: all.length };
    });
  }, [flows, rju, t, lim]);

  const wide = w >= 640;
  const sum = Math.max(1, total);
  // Guruh kam bo'lsa ustun past: bitta guruh 'devor' bo'lib ko'rinmasin
  // Ko'rinadigan qatorlar soni: ochiq guruh va guruhsiz manzillar stansiyalari bilan
  const rowsN = groups.reduce((a, g) => a + (g.g === '?' || groups.length === 1 || open.has(g.g) ? g.st.length : 1), 0);
  const k = Math.min(wide ? 420 : 220, (wide ? 70 : 50) + rowsN * (wide ? 22 : 14)) / sum;
  const th = (n: number) => Math.max(2, n * k);
  const GH = wide ? 62 : 52;
  const HEAD = wide ? 50 : 44;
  const SH = wide ? 40 : 34;
  const GAP = wide ? 8 : 6;

  // Joylashuv: har guruh qatori; ochiq guruhda sarlavha + stansiya qatorlari, tugun stansiyalar o'rtasida
  // direct: MTU / davlati noma'lum manzillar guruhsiz, lenta to'g'ri stansiyaga (egasi: "Не определено" kerak emas)
  type GL = Grp & { y: number; h: number; ny: number; nh: number; isOpen: boolean; direct: boolean; sts: (St & { y: number; h: number })[] };
  const lay: GL[] = [];
  let y = 4;
  for (const gr of groups) {
    const nh = th(gr.n);
    if (gr.g === '?') {
      const y0 = y;
      const sts = gr.st.map((s) => { const h = Math.max(SH, th(s.n) + 8); const r = { ...s, y, h }; y += h; return r; });
      lay.push({ ...gr, y: y0, h: y - y0, ny: 0, nh: 0, isOpen: true, direct: true, sts });
      y += GAP + 10;
      continue;
    }
    // Yagona guruh doim ochiq: yopilsa diagrammada ko'radigan narsa qolmaydi
    const isOpen = groups.length === 1 || open.has(gr.g);
    if (!isOpen) {
      const h = Math.max(GH, nh + 12);
      lay.push({ ...gr, y, h, ny: y + (h - nh) / 2, nh, isOpen, direct: false, sts: [] });
      y += h + GAP;
      continue;
    }
    const y0 = y;
    y += HEAD;
    const sts = gr.st.map((s) => { const h = Math.max(SH, th(s.n) + 8); const r = { ...s, y, h }; y += h; return r; });
    const mid = (y0 + HEAD + y) / 2;
    lay.push({ ...gr, y: y0, h: y - y0, ny: mid - nh / 2, nh, isOpen, direct: false, sts });
    y += GAP + 10;
  }
  const oh = groups.reduce((a, g) => a + g.n * k, 0);
  const H = Math.max(y + 4, oh + 24, wide ? 220 : 140);
  const OX = wide ? Math.min(230, Math.round(w * 0.19)) : 2;
  const BW = wide ? 14 : 8;
  const NX = Math.round(w * (wide ? 0.42 : 0.3));
  const NW = wide ? 10 : 7;
  const SX = Math.round(w * (wide ? 0.66 : 0.56));
  const oy = (H - oh) / 2;
  const toggle = (g: string) => setOpen((p) => { const n = new Set(p); if (n.has(g)) n.delete(g); else n.add(g); return n; });
  // To'ldirilgan lenta: chapda [a0,a1], o'ngda [b0,b1]
  const band = (x0: number, a0: number, a1: number, x1: number, b0: number, b1: number) => {
    const m = (x0 + x1) / 2;
    return `M${x0} ${a0} C${m} ${a0} ${m} ${b0} ${x1} ${b0} L${x1} ${b1} C${m} ${b1} ${m} ${a1} ${x0} ${a1} Z`;
  };
  const dim = (g: string) => (hov && hov !== g ? 0.35 : 1);
  // Oqim zarrachalari: lenta ichida 1-3 yo'lak, oq nuqtalar chapdan o'ngga oqadi (qalin lentada ko'proq yo'lak)
  const stream = (x0: number, a0: number, a1: number, x1: number, b0: number, b1: number, key: string) => {
    const t0 = a1 - a0;
    const n = t0 >= 40 ? 3 : t0 >= 12 ? 2 : t0 >= 3 ? 1 : 0;
    const m = (x0 + x1) / 2;
    const r = Math.min(3.5, Math.max(1.8, t0 / 9));
    return Array.from({ length: n }, (_, i) => {
      const f = (i + 1) / (n + 1);
      const ya = a0 + t0 * f;
      const yb = b0 + (b1 - b0) * f;
      return <path key={`${key}-${i}`} d={`M${x0} ${ya} C${m} ${ya} ${m} ${yb} ${x1} ${yb}`} fill="none" stroke="#fff" strokeOpacity={0.9} strokeWidth={r}
        strokeLinecap="round" strokeDasharray="0.1 11.9" className="ys-flow-dots" style={{ animationDelay: `${-i * 0.47}s` }} />;
    });
  };
  let acc = oy;
  // Ikki rangli lenta: yuqori qismi yuklangan (TEAL), pastki qismi bo'sh (EMPTY); qalinligi soniga mos
  const duo = (x0: number, a0: number, x1: number, b0: number, th0: number, frac: number, key: string) => {
    const tl = th0 * frac;
    return (
      <>
        {tl > 0.01 ? <path d={band(x0, a0, a0 + tl, x1, b0, b0 + tl)} fill="url(#sk-L)" /> : null}
        {th0 - tl > 0.01 ? <path d={band(x0, a0 + tl, a0 + th0, x1, b0 + tl, b0 + th0)} fill="url(#sk-E)" /> : null}
        {stream(x0, a0, a0 + th0, x1, b0, b0 + th0, key)}
      </>
    );
  };
  const totL = groups.reduce((a, g) => a + g.nL, 0);

  return (
    <div>
      {!wide ? <p className="text-sm"><b className="font-display text-base">{origin}</b> <span className="text-muted">· {t('wagonsTotal', { n: total })}</span></p> : null}
      {/* Yuklangan / bo'sh ulushi (egasi: "necha foiz yukli, necha foiz bo'sh yurgani ko'rinsin") */}
      <div className="mt-1 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-xs">
        {([[TEAL, 'loaded', totL], [EMPTY, 'empty', total - totL]] as const).map(([c, k, v]) => (
          <span key={k} className={`inline-flex items-center gap-1.5 ${v ? '' : 'opacity-40'}`}>
            <span className="h-2.5 w-6 rounded-full" style={{ background: c }} />
            <span className="font-semibold">{t(`legend.${k}`)}</span>
            <span className="font-mono tabular-nums text-muted">{v.toLocaleString('ru-RU')}</span>
            <b className="font-mono tabular-nums" style={{ color: c }}>{Math.round((v / sum) * 100)}%</b>
          </span>
        ))}
        <span className="flex h-2.5 w-full max-w-[280px] overflow-hidden rounded-full bg-sand" aria-hidden="true">
          <span style={{ width: `${(totL / sum) * 100}%`, background: TEAL }} />
          <span style={{ width: `${((total - totL) / sum) * 100}%`, background: EMPTY }} />
        </span>
      </div>
      <div ref={box} className="relative mt-2" style={{ height: H }}>
        <svg width={w} height={H} className="absolute inset-0" aria-hidden="true">
          <defs>
            {([['sk-L', TEAL], ['sk-E', EMPTY]] as const).map(([id, c]) => (
              <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse" x1={OX} x2={SX}>
                <stop offset="0" stopColor={c} stopOpacity={0.3} />
                <stop offset="1" stopColor={c} stopOpacity={0.62} />
              </linearGradient>
            ))}
            {lay.map((g, i) => (
              <linearGradient key={g.g} id={`sk-${i}`} gradientUnits="userSpaceOnUse" x1={OX + BW} x2={NX}>
                <stop offset="0" stopColor={NAVY} stopOpacity={0.22} />
                <stop offset="1" stopColor={colorOf(g.g)} stopOpacity={0.5} />
              </linearGradient>
            ))}
          </defs>
          <rect x={OX} y={oy} width={BW} height={oh} rx={3} fill={NAVY} />
          {lay.map((g, i) => {
            if (g.direct) {
              return (
                <g key={g.g} style={{ opacity: dim(g.g), transition: 'opacity .15s' }}>
                  {g.sts.map((s) => {
                    const ss = s.n * k;
                    const a0 = acc;
                    acc += ss;
                    const ty = s.y + s.h / 2 - ss / 2;
                    return (
                      <g key={s.name}>
                        {duo(OX + BW, a0, SX - 14, ty, ss, s.nL / Math.max(1, s.n), `d|${s.name}`)}
                        <rect x={SX - 14} y={ty} width={5} height={Math.max(2, ss)} rx={1} fill={NAVY} fillOpacity={0.55} />
                      </g>
                    );
                  })}
                </g>
              );
            }
            const seg = g.n * k;
            const a0 = acc;
            acc += seg;
            const c = colorOf(g.g);
            // Tugun lenta qalinligidan katta bo'lsa (min 2px), lenta tugun o'rtasiga keladi
            const b0 = g.ny + (g.nh - seg) / 2;
            let sacc = g.ny;
            return (
              <g key={g.g} style={{ opacity: dim(g.g), transition: 'opacity .15s' }}>
                {duo(OX + BW, a0, NX, b0, seg, g.nL / Math.max(1, g.n), g.g)}
                <rect x={NX} y={g.ny} width={NW} height={g.nh} rx={2} fill={c} />
                {g.sts.map((s) => {
                  const ss = (s.n / Math.max(1, g.n)) * g.nh;
                  const s0 = sacc;
                  sacc += ss;
                  const ty = s.y + s.h / 2 - ss / 2;
                  return (
                    <g key={s.name}>
                      {duo(NX + NW, s0, SX - 14, ty, ss, s.nL / Math.max(1, s.n), `${g.g}|${s.name}`)}
                      <rect x={SX - 14} y={ty} width={5} height={Math.max(2, ss)} rx={1} fill={c} />
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
        {wide ? (
          <div className="pointer-events-none absolute flex flex-col items-end justify-center pr-4 text-right" style={{ left: 0, width: OX, top: 0, height: H }}>
            <p className="font-display text-[22px] font-bold leading-tight">{origin}</p>
            <p className="mt-1 font-mono text-sm font-semibold text-muted">{t('wagonsTotal', { n: total })}</p>
          </div>
        ) : null}
        {lay.map((g) => {
          const c = colorOf(g.g);
          const pct = Math.round((g.n / sum) * 100);
          const label = (
            <button type="button" onClick={() => toggle(g.g)} aria-expanded={g.isOpen} onMouseEnter={() => setHov(g.g)} onMouseLeave={() => setHov(null)}
              className="group flex w-full min-w-0 items-center gap-3 rounded-xl px-2 py-1 text-left transition-colors hover:bg-sand/70">
              <Flag c={flagOf(g.g)} h={wide ? 18 : 14} />
              <span className="min-w-0">
                <span className={`block truncate font-semibold ${wide ? 'text-base' : 'text-sm'}`} style={{ color: c }}>{gName(g.g)}</span>
                <span className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted">
                  <b className={`font-mono tabular-nums text-ink ${wide ? 'text-lg' : 'text-sm'}`}>{g.n.toLocaleString('ru-RU')}</b>
                  <span>{pct}%</span>
                  {g.arrived ? <b style={{ color: AMBER }} title={t('arrivedHint')}>↓{g.arrived}</b> : null}
                  {/* Guruh ichida yuklangan / bo'sh: ikkalasi bo'lsa kichik chiziq va foizlar */}
                  {g.nL && g.nL < g.n ? (
                    <span className="inline-flex items-center gap-1.5" title={`${t('legend.loaded')} ${g.nL} · ${t('legend.empty')} ${g.n - g.nL}`}>
                      <span className="flex h-1.5 w-12 overflow-hidden rounded-full">
                        <span style={{ width: `${(g.nL / g.n) * 100}%`, background: TEAL }} />
                        <span className="flex-1" style={{ background: EMPTY }} />
                      </span>
                      <b style={{ color: TEAL }}>{Math.round((g.nL / g.n) * 100)}%</b>
                      <b style={{ color: EMPTY }}>{100 - Math.round((g.nL / g.n) * 100)}%</b>
                    </span>
                  ) : null}
                </span>
              </span>
              <span className="ml-auto shrink-0 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-semibold text-muted group-hover:border-navy/40 group-hover:text-ink">
                {g.isOpen ? `▾ ${t('close')}` : `${t('stations', { n: g.stations })} ›`}
              </span>
            </button>
          );
          return (
            <div key={g.g}>
              {g.direct ? null : <div className="absolute flex items-center" style={g.isOpen ? { top: g.y, height: HEAD, left: NX - (wide ? 8 : 4), right: 0 } : { top: g.y, height: g.h, left: NX + NW + 6, right: 0 }}>
                {label}
              </div>}
              {g.sts.map((s) => (
                <div key={s.name} className="absolute right-0 flex items-center" style={{ top: s.y, height: s.h, left: SX - 6 }}>
                  {s.rest ? (
                    <span className={`flex min-w-0 items-center gap-2 ${wide ? 'text-[15px]' : 'text-xs'}`}>
                      <Flag c="" h={wide ? 14 : 12} />
                      <b className="w-12 shrink-0 text-right font-mono tabular-nums">{s.n}</b>
                      <button type="button" onClick={() => setLim((p) => ({ ...p, [g.g]: (p[g.g] ?? ST_TOP) + 20 }))}
                        className="min-h-9 shrink-0 rounded-full border border-navy/30 bg-white px-3 text-xs font-semibold text-navy hover:bg-navy hover:text-white">
                        {t('moreSt', { n: Math.min(20, s.rest), all: s.rest })}
                      </button>
                      <button type="button" onClick={() => onStation(g.g, s)} className="min-h-9 shrink-0 rounded-full px-2 text-xs font-semibold text-teal-ink hover:bg-sand">{t('cardsShort')} ›</button>
                    </span>
                  ) : (
                  <button type="button" onClick={() => onStation(g.g, s)} title={t('cardsHint')}
                    className={`group flex min-w-0 max-w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-sand/80 ${wide ? 'text-[15px]' : 'text-xs'}`}>
                    <Flag c={s.country} h={wide ? 14 : 12} />
                    <b className="w-12 shrink-0 text-right font-mono tabular-nums">{s.n}</b>
                    <span className="truncate">{s.name}</span>
                    {s.arrived ? <b className="shrink-0 text-xs" style={{ color: AMBER }} title={t('arrivedHint')}>↓{s.arrived}</b> : null}
                    <span className="shrink-0 text-xs font-semibold text-teal-ink opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{t('cardsShort')} ›</span>
                  </button>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted"><b style={{ color: AMBER }}>↓</b> {t('arrivedHint')}</p>
    </div>
  );
}

type LineF = { type: 'Feature'; properties: { i: number; loaded: boolean; sel: boolean; w: number }; geometry: { type: 'LineString'; coordinates: [number, number][] } };

/** Xarita: yo'nalish yoylari va hozir turgan joylar. Ma'lumot o'zgarsa manba yangilanadi, xarita qayta yaratilmaydi. */
function FlowMap({ flows, ll, ready: has, sel, onSel, label }: { flows: FleetFlow[]; ll: Record<string, [number, number]>; ready: boolean; sel: number | null; onSel: (i: number | null) => void; label: string }) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<import('maplibre-gl').Map | null>(null);
  const [ready, setReady] = useState(false);
  const framed = useRef('');
  const selRef = useRef(onSel);
  selRef.current = onSel;

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    let gone = false;
    import('maplibre-gl').then(({ Map, NavigationControl, setWorkerUrl }) => {
      if (gone) return;
      setWorkerUrl(WORKER_URL);
      const m = new Map({ container: node, style: STYLE, bounds: UZ_BOUNDS, fitBoundsOptions: { padding: 16 }, attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
      m.touchZoomRotate.disableRotation();
      m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
      m.on('load', () => {
        const empty = { type: 'FeatureCollection' as const, features: [] };
        m.addSource('fl-lines', { type: 'geojson', data: empty });
        m.addSource('fl-now', { type: 'geojson', data: empty });
        m.addLayer({ id: 'fl-empty', type: 'line', source: 'fl-lines', filter: ['==', ['get', 'loaded'], false], layout: { 'line-cap': 'butt' },
          paint: { 'line-color': ['case', ['get', 'sel'], PICK, EMPTY], 'line-width': ['get', 'w'], 'line-opacity': 0.85, 'line-dasharray': [2, 1.5] } });
        m.addLayer({ id: 'fl-loaded', type: 'line', source: 'fl-lines', filter: ['==', ['get', 'loaded'], true], layout: { 'line-cap': 'round' },
          paint: { 'line-color': ['case', ['get', 'sel'], PICK, TEAL], 'line-width': ['get', 'w'], 'line-opacity': 0.8 } });
        m.addLayer({ id: 'fl-now', type: 'circle', source: 'fl-now',
          paint: { 'circle-radius': ['get', 'r'], 'circle-color': NAVY, 'circle-opacity': 0.85, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
        m.addLayer({ id: 'fl-now-n', type: 'symbol', source: 'fl-now', filter: ['>=', ['get', 'n'], 3],
          layout: { 'text-field': ['to-string', ['get', 'n']], 'text-size': 10, 'text-font': ['Montserrat Medium', 'Open Sans Bold', 'Noto Sans Regular'], 'text-allow-overlap': true },
          paint: { 'text-color': '#fff' } });
        for (const id of ['fl-loaded', 'fl-empty']) {
          m.on('click', id, (e) => { const i = e.features?.[0]?.properties?.i; if (typeof i === 'number') selRef.current(i); });
          m.on('mouseenter', id, () => { m.getCanvas().style.cursor = 'pointer'; });
          m.on('mouseleave', id, () => { m.getCanvas().style.cursor = ''; });
        }
        map.current = m;
        setReady(true);
      });
    });
    return () => { gone = true; map.current?.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!ready || !m || !has) return;
    const max = Math.max(1, ...flows.map((f) => f.wagons));
    const lines: LineF[] = [];
    const now = new Map<string, { ll: [number, number]; n: number }>();
    const pts: [number, number][] = [];
    let drawn = 0;
    flows.forEach((f, i) => {
      const a = ll[stationKey(f.from)];
      const b = ll[stationKey(f.to)];
      if (a && b && (drawn < MAP_TOP || i === sel)) {
        drawn++;
        pts.push(a, b);
        lines.push({ type: 'Feature', properties: { i, loaded: f.loaded, sel: sel === i, w: 1.5 + 7 * Math.sqrt(f.wagons / max) }, geometry: { type: 'LineString', coordinates: arc(a, b) } });
      }
      for (const [s, n] of f.now) {
        const k = stationKey(s);
        const p = ll[k];
        if (!p) continue;
        const r = now.get(k) ?? { ll: p, n: 0 };
        r.n += n;
        now.set(k, r);
      }
    });
    // Tanlangan yo'nalish ustida chizilsin
    lines.sort((x, y) => Number(x.properties.sel) - Number(y.properties.sel));
    const nmax = Math.max(1, ...[...now.values()].map((x) => x.n));
    (m.getSource('fl-lines') as import('maplibre-gl').GeoJSONSource).setData({ type: 'FeatureCollection', features: lines });
    (m.getSource('fl-now') as import('maplibre-gl').GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: [...now.values()].map((x) => ({ type: 'Feature', properties: { n: x.n, r: 3 + 9 * Math.sqrt(x.n / nmax) }, geometry: { type: 'Point', coordinates: [x.ll[1], x.ll[0]] } })),
    });
    // Kadr ma'lumotga: filtr o'zgarganda bir marta (tanlashda emas)
    const sig = `${flows.length}|${flows[0]?.from}|${flows[0]?.to}`;
    if (sel == null && pts.length && framed.current !== sig) {
      framed.current = sig;
      const lat = pts.map((p) => p[0]);
      const lng = pts.map((p) => p[1]);
      m.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { padding: 28, maxZoom: 8, duration: 0 });
    }
    if (sel != null) {
      const f = flows[sel];
      const a = f && ll[stationKey(f.from)];
      const b = f && ll[stationKey(f.to)];
      if (a && b) m.fitBounds([[Math.min(a[1], b[1]), Math.min(a[0], b[0])], [Math.max(a[1], b[1]), Math.max(a[0], b[0])]], { padding: 48, maxZoom: 9, duration: 400 });
    }
  }, [ready, has, ll, flows, sel]);

  return <div ref={el} className="ys-map ys-map-app mt-3 h-72 w-full overflow-hidden rounded-card border border-line bg-sand sm:h-96" role="img" aria-label={label} />;
}

/** Ikki nuqta orasida yoy: qarama-qarshi yo'nalishlar ustma-ust tushmasin (yoy doim harakat yo'nalishining o'ng tomoniga). */
function arc(a: [number, number], b: [number, number]): [number, number][] {
  const [x1, y1] = [a[1], a[0]];
  const [x2, y2] = [b[1], b[0]];
  const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
  const [dx, dy] = [x2 - x1, y2 - y1];
  const [cx, cy] = [mx + dy * 0.18, my - dx * 0.18];
  const out: [number, number][] = [];
  for (let i = 0; i <= 20; i++) {
    const k = i / 20;
    out.push([(1 - k) ** 2 * x1 + 2 * (1 - k) * k * cx + k * k * x2, (1 - k) ** 2 * y1 + 2 * (1 - k) * k * cy + k * k * y2]);
  }
  return out;
}

type CF = 'all' | 'arrived' | 'moving' | 'standing';
/**
 * Manzil bosilganda: shu manzilga ketayotgan vagonlarning to'liq kartalari (o'ngdan chiquvchi panel, telefonda butun ekran).
 * Avval yo'ldagilar, eng uzoq operatsiyasiz turgani oldinda; yetib kelganlar oxirida. Raqam bo'yicha qidiruv va holat filtri.
 */
function CardsDrawer({ pick, wagons, onClose, refAt, idleDays, company, t, flagFor }: {
  pick: Pick; wagons: Wagon[]; onClose: () => void; refAt: number; idleDays: number; company: string; t: Tr; flagFor: (w: Wagon) => string;
}) {
  const [q, setQ] = useState('');
  const [f, setF] = useState<CF>('all');
  const [shown, setShown] = useState(30);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [onClose]);
  const kindOf = (w: Wagon): CF => (stationKey(w.station) === stationKey(w.dest) ? 'arrived' : w.train ? 'moving' : 'standing');
  const sorted = useMemo(() => [...wagons].sort((a, b) => Number(kindOf(a) === 'arrived') - Number(kindOf(b) === 'arrived') || (a.opAt ?? 0) - (b.opAt ?? 0)), [wagons]);
  const n = { all: wagons.length, arrived: 0, moving: 0, standing: 0 };
  for (const w of wagons) n[kindOf(w)]++;
  const list = sorted.filter((w) => (f === 'all' || kindOf(w) === f) && (!q || w.no.includes(q.trim())));
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/30" onClick={onClose} role="presentation">
      <aside role="dialog" aria-modal="true" aria-label={pick.title} onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-[540px] flex-col bg-[#F6F4EF] shadow-2xl">
        <div className="border-b border-line bg-white px-4 pb-3 pt-4">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{t('cardsTitle')}</p>
              <h3 className="flex items-center gap-2 font-display text-xl font-bold">{pick.flag ? <Flag c={pick.flag} /> : null}<span className="truncate">{pick.title}</span></h3>
              <p className="text-sm text-muted">{t('wagonsTotal', { n: n.all })}{n.arrived ? <b className="ml-2" style={{ color: AMBER }}>↓{n.arrived}</b> : null}</p>
            </div>
            <button ref={closeRef} type="button" onClick={onClose} aria-label={t('close')} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-sand">
              <XIcon size={18} aria-hidden="true" />
            </button>
          </div>
          <input value={q} onChange={(e) => { setQ(e.target.value.replace(/\D/g, '')); setShown(30); }} inputMode="numeric" placeholder={t('searchNo')} aria-label={t('searchNo')}
            className="mt-3 min-h-10 w-full rounded-full border border-line bg-white px-4 font-mono text-sm" />
          <div className="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">
            {(['all', 'moving', 'standing', 'arrived'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={f === k} onClick={() => { setF(k); setShown(30); }} disabled={!n[k] && k !== 'all'}
                className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold disabled:opacity-40 ${f === k ? 'border-navy bg-navy text-white' : 'border-line bg-white'}`}>
                {t(`cf.${k}`)} <span className="font-mono opacity-70">{n[k]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-3">
          {list.length === 0 ? <p className="p-3 text-sm text-muted">{t('none')}</p> : null}
          <ul className="space-y-2">
            {list.slice(0, shown).map((w) => (
              <WagonCard key={w.no} w={w} refAt={refAt} idleDays={idleDays} company={company} full destFlag={flagFor(w)}
                card="rounded-2xl border border-line bg-white" />
            ))}
          </ul>
          {list.length > shown ? (
            <button type="button" onClick={() => setShown((s) => s + 30)} className="mt-3 min-h-11 w-full rounded-full border border-line bg-white text-sm font-semibold">{t('more', { n: list.length - shown })}</button>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

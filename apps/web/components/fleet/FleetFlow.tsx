'use client';
/**
 * «Oqim»: operator vagonlari qayerdan qayerga ketyapti (egasi 2026-12-05: d-railway «Yuk turlari» oqimi kabi,
 * mo'ljal olishga qulay; "yuklari shunday ko'rinsin", "filtrlarning barchasi ishlasin").
 *
 * Asosiy ko'rinish lenta (Sankey): chapda jo'natish stansiyasi (yoki butun park), o'ngda manzillar MTU va davlatlar
 * bo'yicha, lenta qalinligi vagon soniga qarab, katta oqimda harakatlanuvchi nuqtalar. Guruh bosilsa ichidagi
 * stansiyalar ochiladi: soni va ↓ manzilga yetib kelganlari.
 * Filtrlar hammasi birga, vagon darajasida: rejim (yuklangan / bo'sh yurish), rod (yuqorida), qayerdan, yuk, manzil.
 * Ular lenta, sonlar, xarita va ro'yxatga bir xil qo'llanadi. Xarita ixtiyoriy (tugma bilan).
 */
import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CaretDownIcon, CaretUpIcon, MapTrifoldIcon } from '@phosphor-icons/react';
import { RJU_LABELS, fleetFlows, stationKey, type FleetFlow, type FlowRow, type Rju } from '@yuksaroy/domain';
import { api } from '@/lib/api';
import { STYLE, UZ_BOUNDS, WORKER_URL } from '@/components/map/mapStyle';
import { Flag } from './Flag';

type Mode = 'loaded' | 'empty' | 'all';
type Places = { ll: Record<string, [number, number]>; rju: Record<string, string> };
const TEAL = '#077F84';
const GREY = '#8A94A6';
const PICK = '#FD7B03';
const NAVY = '#002352';
const AMBER = '#B45309';
const LIST = 25;
/** Xaritada koordinatasi bor eng katta yo'nalishlar: yuzlab chiziq bir-biriga o'ralib qoladi. Qolgani ro'yxatda. */
const MAP_TOP = 30;
/** Ochilgan guruhda shuncha stansiya, qolgani "boshqa N ta stansiya" bitta qatorda. */
const ST_TOP = 8;
const ROW = 44;
const GROUP_COLOR: Record<string, string> = {
  TAS: '#1F5A9E', KOK: '#0F7C8A', KUN: '#5B4CE0', BUX: '#0E7C6B', KAR: '#7C3AED', TER: '#2563EB', UZ: '#3F6E8C',
};
const FOREIGN = '#D97706';
const colorOf = (g: string) => GROUP_COLOR[g] ?? (g === '?' ? GREY : FOREIGN);

let placesCache: Promise<Places> | null = null;
const loadPlaces = () => (placesCache ??= api<Places>('/fleet/places').catch((e) => { placesCache = null; throw e; }));

/** Manzil guruhi: xorij davlat kodi, O'zbekistonda MTU kodi; MTU topilmasa UZ, hech narsa ma'lum bo'lmasa '?'. */
function groupOf(f: FleetFlow, rju: Record<string, string>): string {
  if (f.country && f.country !== 'UZ') return f.country;
  return rju[stationKey(f.to)] ?? (f.country === 'UZ' ? 'UZ' : '?');
}
/** Vagonning manzil guruhi (filtr uchun), groupOf bilan bir qoida. */
function wagonGroup(w: FlowRow, rju: Record<string, string>): string {
  if (w.destCountry && w.destCountry !== 'UZ') return w.destCountry;
  return rju[stationKey(w.dest)] ?? (w.destCountry === 'UZ' ? 'UZ' : '?');
}

export function FleetFlowView({ wagons, card }: { wagons: FlowRow[]; card: string }) {
  const t = useTranslations('fleet.flow');
  const tf = useTranslations('fleet');
  const [places, setPlaces] = useState<Places | null>(null);
  const [mode, setMode] = useState<Mode>('loaded');
  const [origin, setOrigin] = useState('');
  const [cargo, setCargo] = useState('');
  const [dest, setDest] = useState('');
  const [sel, setSel] = useState<number | null>(null);
  const [shown, setShown] = useState(LIST);
  const [map, setMap] = useState(false);

  useEffect(() => { loadPlaces().then(setPlaces).catch(() => setPlaces({ ll: {}, rju: {} })); }, []);
  const rju = places?.rju ?? {};
  const gName = (g: string) => (g in RJU_LABELS ? t('mtu', { name: RJU_LABELS[g as Rju] }) : t(`cty.${['UZ', 'KZ', 'KG', 'TJ', 'TM', 'AF', 'RU'].includes(g) ? g : 'X'}`));

  // Filtrlar vagon darajasida; har filtr varianti qolgan filtrlar bo'yicha sanaladi (bo'sh variant chiqmaydi)
  const isOn = (w: FlowRow, skip: 'origin' | 'cargo' | 'dest' | null) => {
    if (mode !== 'all' && w.loaded !== (mode === 'loaded')) return false;
    const from = w.loaded ? (w.from || w.station) : w.station;
    if (skip !== 'origin' && origin && stationKey(from) !== origin) return false;
    if (skip !== 'cargo' && cargo && w.cargo !== cargo) return false;
    if (skip !== 'dest' && dest && wagonGroup(w, rju) !== dest) return false;
    return true;
  };
  const opts = useMemo(() => {
    const count = (skip: 'origin' | 'cargo' | 'dest', key: (w: FlowRow) => [string, string] | null) => {
      const m = new Map<string, { label: string; n: number }>();
      for (const w of wagons) {
        if (!w.dest || !isOn(w, skip)) continue;
        const kv = key(w);
        if (!kv || !kv[0]) continue;
        const r = m.get(kv[0]) ?? { label: kv[1], n: 0 };
        r.n++;
        m.set(kv[0], r);
      }
      return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
    };
    return {
      origin: count('origin', (w) => { const n = w.loaded ? (w.from || w.station) : w.station; return [stationKey(n), n]; }).slice(0, 60),
      cargo: count('cargo', (w) => (w.loaded && w.cargo ? [w.cargo, w.cargo] : null)).slice(0, 40),
      dest: count('dest', (w) => { const g = wagonGroup(w, rju); return [g, g]; }),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wagons, mode, origin, cargo, dest, places]);

  const flows = useMemo(() => fleetFlows(wagons.filter((w) => isOn(w, null))), [wagons, mode, origin, cargo, dest, places]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = flows.reduce((s, f) => ({ wagons: s.wagons + f.wagons, inTrain: s.inTrain + f.inTrain, arrived: s.arrived + f.arrived }), { wagons: 0, inTrain: 0, arrived: 0 });
  const ll = places?.ll ?? {};
  const offMap = places ? flows.filter((f) => !ll[stationKey(f.from)] || !ll[stationKey(f.to)]).length : 0;
  const pick = (i: number | null) => setSel(sel === i ? null : i);
  const reset = (fn: () => void) => { fn(); setSel(null); setShown(LIST); };
  const originName = origin ? (opts.origin.find(([k]) => k === origin)?.[1].label ?? origin) : t('allOrigins');
  const SELECT = 'min-h-10 w-full truncate rounded-xl border border-line bg-white px-2 text-sm font-normal';
  const filtered = !!(origin || cargo || dest);
  const groupLabel = (f: FleetFlow) => gName(groupOf(f, rju));

  return (
    <div className="lg:grid lg:grid-cols-[296px_minmax(0,1fr)] lg:items-start lg:gap-5">
      {/* Filtrlar paneli: saytda chapda yopishqoq, telefonda tepada */}
      <aside className={`${card} space-y-3 p-4 lg:sticky lg:top-24`}>
        <p className="text-sm text-muted">{t('lead')}</p>
        <div role="group" aria-label={t('fMode')} className="grid grid-cols-3 gap-1 rounded-full bg-sand p-1">
          {(['loaded', 'empty', 'all'] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => reset(() => { setMode(m); if (m === 'empty') setCargo(''); })}
              className={`min-h-9 truncate rounded-full px-1 text-xs font-semibold ${mode === m ? 'bg-navy text-white' : 'text-ink'}`}>
              {t(`mode.${m}`)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 lg:grid-cols-1">
          <label className="block text-xs font-semibold text-muted">{t('fFrom')}
            <select value={origin} onChange={(e) => reset(() => setOrigin(e.target.value))} className={`${SELECT} mt-1`}>
              <option value="">{t('allOrigins')}</option>
              {opts.origin.map(([k, o]) => <option key={k} value={k}>{o.label} ({o.n})</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-muted">{t('fCargo')}
            <select value={cargo} disabled={mode === 'empty'} onChange={(e) => reset(() => setCargo(e.target.value))} className={`${SELECT} mt-1 disabled:opacity-50`}>
              <option value="">{t('any')}</option>
              {opts.cargo.map(([k, o]) => <option key={k} value={k}>{o.label} ({o.n})</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-muted">{t('fDest')}
            <select value={dest} onChange={(e) => reset(() => setDest(e.target.value))} className={`${SELECT} mt-1`}>
              <option value="">{t('any')}</option>
              {opts.dest.map(([k, o]) => <option key={k} value={k}>{gName(k)} ({o.n})</option>)}
            </select>
          </label>
        </div>
        {filtered ? (
          <button type="button" onClick={() => reset(() => { setOrigin(''); setCargo(''); setDest(''); })} className="min-h-9 w-full rounded-full border border-line bg-white text-xs font-semibold">{t('clear')}</button>
        ) : null}
        <dl className="grid grid-cols-4 gap-2 border-t border-line pt-3 lg:grid-cols-2">
          {([['wagons', sum.wagons], ['routes', flows.length], ['moving', sum.inTrain], ['arrived', sum.arrived]] as const).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-sand px-2 py-2 text-center">
              <dd className="font-mono text-lg font-bold tabular-nums">{v}</dd>
              <dt className="text-[11px] text-muted">{t(`kpi.${k}`)}</dt>
            </div>
          ))}
        </dl>
      </aside>

      <section className="mt-3 min-w-0 lg:mt-0">
        <div className={`${card} p-3 sm:p-5`}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 flex-1 font-display text-lg font-bold">{t('title')}</h2>
            <div role="tablist" aria-label={t('title')} className="flex gap-1 rounded-full bg-sand p-1">
              {(['band', 'map'] as const).map((v) => (
                <button key={v} type="button" role="tab" aria-selected={(map ? 'map' : 'band') === v} onClick={() => setMap(v === 'map')}
                  className={`flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${(map ? 'map' : 'band') === v ? 'bg-white shadow-sm' : 'text-muted'}`}>
                  {v === 'map' ? <MapTrifoldIcon size={14} aria-hidden="true" /> : null}{t(v === 'map' ? 'viewMap' : 'viewBand')}
                </button>
              ))}
            </div>
          </div>
          {flows.length === 0 ? <p className="mt-3 rounded-xl bg-sand p-3 text-sm text-muted">{t('none')}</p> : map ? (
            <>
              <FlowMap flows={flows} ll={ll} ready={!!places} sel={sel} onSel={pick} label={t('mapLabel')} />
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span className="inline-flex items-center gap-1"><span className="h-1 w-5 rounded" style={{ background: TEAL }} />{t('legend.loaded')}</span>
                <span className="inline-flex items-center gap-1"><span className="h-0 w-5 border-t-2 border-dashed" style={{ borderColor: GREY }} />{t('legend.empty')}</span>
                <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: NAVY }} />{t('legend.now')}</span>
              </div>
              {flows.length - offMap > MAP_TOP ? <p className="mt-1 text-xs text-muted">{t('mapTop', { n: MAP_TOP })}</p> : null}
              {offMap ? <p className="mt-1 text-xs text-muted">{t('offMap', { n: offMap })}</p> : null}
            </>
          ) : (
            <div className="mt-3"><Sankey flows={flows} rju={rju} origin={originName} total={sum.wagons} gName={gName} t={t} /></div>
          )}
        </div>

        {flows.length ? (
          <div className={`${card} mt-3 overflow-hidden`}>
            <h2 className="px-4 pb-2 pt-4 font-display text-base font-bold">{t('routes', { n: flows.length })}</h2>
            {/* Saytda jadval, telefonda kartalar: bitta ro'yxat, bitta tanlash */}
            <table className="hidden w-full text-sm lg:table">
              <thead className="border-y border-line bg-sand/60 text-left text-xs text-muted">
                <tr>
                  <th className="px-4 py-2 font-semibold">{t('colRoute')}</th>
                  <th className="px-2 py-2 font-semibold">{t('colGroup')}</th>
                  <th className="px-2 py-2 font-semibold">{t('colCargo')}</th>
                  <th className="px-2 py-2 text-right font-semibold">{t('kpi.wagons')}</th>
                  <th className="whitespace-nowrap px-2 py-2 text-right font-semibold">{t('kpi.moving')}</th>
                  <th className="whitespace-nowrap px-4 py-2 text-right font-semibold">{t('kpi.arrived')}</th>
                </tr>
              </thead>
              <tbody>
                {flows.slice(0, shown).map((f, i) => (
                  <FlowTr key={`${f.loaded}|${f.from}|${f.to}`} f={f} open={sel === i} onClick={() => pick(i)} group={groupLabel(f)} t={t} />
                ))}
              </tbody>
            </table>
            <ul className="space-y-2 px-3 pb-3 lg:hidden">
              {flows.slice(0, shown).map((f, i) => {
                const open = sel === i;
                return (
                  <li key={`${f.loaded}|${f.from}|${f.to}`} className="overflow-hidden rounded-xl border border-line">
                    <button type="button" onClick={() => pick(i)} aria-expanded={open} className="flex w-full items-center gap-3 p-3 text-left">
                      <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: open ? PICK : f.loaded ? TEAL : GREY }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{f.from} <span className="text-muted">→</span> {f.to}</span>
                        <span className="block text-xs text-muted">
                          {[groupLabel(f), f.inTrain ? t('inTrain', { n: f.inTrain }) : '', f.arrived ? t('arrived', { n: f.arrived }) : ''].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-sm font-bold tabular-nums">{tf('wagonsN', { n: f.wagons })}</span>
                      {open ? <CaretUpIcon size={14} aria-hidden="true" /> : <CaretDownIcon size={14} aria-hidden="true" />}
                    </button>
                    {open ? <FlowDetail f={f} t={t} /> : null}
                  </li>
                );
              })}
            </ul>
            {flows.length > shown ? (
              <div className="px-3 pb-3">
                <button type="button" onClick={() => setShown((s) => s + LIST)} className="min-h-11 w-full rounded-full border border-line bg-white text-sm font-semibold">
                  {t('more', { n: flows.length - shown })}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Yo'nalish tafsiloti: yuk, hozir qayerda, vagon raqamlari. */
function FlowDetail({ f, t }: { f: FleetFlow; t: Tr }) {
  return (
    <div className="space-y-1.5 border-t border-line bg-sand/40 px-4 pb-3 pt-2 text-xs">
      {f.cargo.length ? <p><b>{t('cargo')}</b> {f.cargo.slice(0, 4).map(([c, n]) => `${c} ${n}`).join(', ')}</p> : null}
      <p><b>{t('now')}</b> {f.now.slice(0, 6).map(([s, n]) => `${s} ${n}`).join(', ')}</p>
      <p className="font-mono leading-relaxed text-muted">{f.nos.slice(0, 80).join(' ')}{f.nos.length > 80 ? ' ...' : ''}</p>
    </div>
  );
}

function FlowTr({ f, open, onClick, group, t }: { f: FleetFlow; open: boolean; onClick: () => void; group: string; t: Tr }) {
  return (
    <>
      <tr onClick={onClick} aria-expanded={open} className={`cursor-pointer border-b border-line hover:bg-sand/50 ${open ? 'bg-sand/50' : ''}`}>
        <td className="px-4 py-2.5">
          <button type="button" onClick={(e) => { e.stopPropagation(); onClick(); }} className="flex items-center gap-2 whitespace-nowrap text-left font-semibold">
            <span className="h-5 w-1 shrink-0 rounded-full" style={{ background: open ? PICK : f.loaded ? TEAL : GREY }} />
            {f.from} <span className="text-muted">→</span> {f.to}
          </button>
        </td>
        <td className="whitespace-nowrap px-2 py-2.5 text-muted">{group}</td>
        <td className="max-w-[200px] truncate px-2 py-2.5 text-muted">{f.cargo.map(([c]) => c).slice(0, 2).join(', ') || '-'}</td>
        <td className="px-2 py-2.5 text-right font-mono font-bold tabular-nums">{f.wagons}</td>
        <td className="px-2 py-2.5 text-right font-mono tabular-nums">{f.inTrain || '-'}</td>
        <td className="px-4 py-2.5 text-right font-mono tabular-nums" style={{ color: f.arrived ? AMBER : undefined }}>{f.arrived ? `↓${f.arrived}` : '-'}</td>
      </tr>
      {open ? <tr><td colSpan={6} className="p-0"><FlowDetail f={f} t={t} /></td></tr> : null}
    </>
  );
}

type Tr = ReturnType<typeof useTranslations<'fleet.flow'>>;
type Row =
  | { kind: 'g'; g: string; n: number; arrived: number; stations: number; y: number; h: number }
  | { kind: 's'; g: string; name: string; n: number; arrived: number; country: string; y: number; h: number };

/**
 * Lenta (d-railway «Yuk turlari» oqimi uslubida): chapda jo'natish stansiyasi nomi va ustun, undan manzil guruhlari
 * (MTU, davlat) tugunlariga lentalar, qalinligi vagon soniga qarab, kattalarida harakatlanuvchi nuqtalar. Guruh
 * tugmasi bosilsa tugundan uning stansiyalariga ingichka lentalar ochiladi (soni, ↓ manzilga yetganlari).
 * Keng ekranda nom ustun chapida; tor ekranda nom tepada. Qatorlar HTML (o'qiladi, bosiladi), lentalar SVG da.
 */
function Sankey({ flows, rju, origin, total, gName, t }: { flows: FleetFlow[]; rju: Record<string, string>; origin: string; total: number; gName: (g: string) => string; t: Tr }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(340);
  const [open, setOpen] = useState<Set<string>>(new Set());
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const groups = useMemo(() => {
    const m = new Map<string, { n: number; arrived: number; st: Map<string, { name: string; n: number; arrived: number; country: string }> }>();
    for (const f of flows) {
      const g = groupOf(f, rju);
      const r = m.get(g) ?? { n: 0, arrived: 0, st: new Map() };
      r.n += f.wagons;
      r.arrived += f.arrived;
      const k = stationKey(f.to);
      const s = r.st.get(k) ?? { name: f.to, n: 0, arrived: 0, country: f.country || (g in RJU_LABELS || g === 'UZ' ? 'UZ' : g) };
      s.n += f.wagons;
      s.arrived += f.arrived;
      r.st.set(k, s);
      m.set(g, r);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [flows, rju]);

  const wide = w >= 640;
  const GH = wide ? 60 : 48;
  const SH = wide ? 40 : 36;
  const rows: Row[] = [];
  let y = 0;
  for (const [g, r] of groups) {
    rows.push({ kind: 'g', g, n: r.n, arrived: r.arrived, stations: r.st.size, y, h: GH });
    y += GH;
    if (!open.has(g)) continue;
    const st = [...r.st.values()].sort((a, b) => b.n - a.n);
    const add = (name: string, n: number, arrived: number, country: string) => { rows.push({ kind: 's', g, name, n, arrived, country, y, h: SH }); y += SH; };
    for (const s of st.slice(0, ST_TOP)) add(s.name, s.n, s.arrived, s.country);
    const rest = st.slice(ST_TOP);
    if (rest.length) add(t('otherSt', { n: rest.length }), rest.reduce((a, s) => a + s.n, 0), rest.reduce((a, s) => a + s.arrived, 0), '');
    y += 8;
  }
  const H = Math.max(y, wide ? 220 : 120);
  // Ustunlar: nom | ustun | guruh tuguni + tugma | stansiyalar
  const OX = wide ? Math.min(230, Math.round(w * 0.2)) : 4;
  const BW = wide ? 16 : 8;
  const NX = Math.round(w * (wide ? 0.42 : 0.3));
  const SX = Math.round(w * (wide ? 0.6 : 0.46));
  const band = Math.min(H * 0.7, wide ? 420 : 180);
  const top = (H - band) / 2;
  const sumN = Math.max(1, total);
  let acc = top;
  const toggle = (g: string) => setOpen((p) => { const n = new Set(p); if (n.has(g)) n.delete(g); else n.add(g); return n; });
  const ribbon = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1} C ${x1 + (x2 - x1) * 0.5} ${y1}, ${x1 + (x2 - x1) * 0.5} ${y2}, ${x2} ${y2}`;

  return (
    <div>
      {!wide ? <p className="text-sm"><b className="font-display">{origin}</b> <span className="text-muted">· {t('wagonsTotal', { n: total })}</span></p> : null}
      <div ref={box} className="relative mt-2" style={{ height: H }}>
        <svg width={w} height={H} className="absolute inset-0" aria-hidden="true">
          <rect x={OX} y={top} width={BW} height={band} rx={4} fill={NAVY} />
          {rows.map((r) => {
            if (r.kind !== 'g') return null;
            const share = r.n / sumN;
            const th = Math.max(1.5, band * share);
            const y0 = acc + th / 2;
            acc += th;
            const yc = r.y + r.h / 2;
            const small = share < 0.03;
            const c = colorOf(r.g);
            const d = ribbon(OX + BW, y0, NX, yc);
            const sw = small ? 1.5 : Math.min(th, r.h - 10);
            return (
              <g key={r.g}>
                <path d={d} fill="none" stroke={c} strokeOpacity={small ? 0.75 : 0.32} strokeWidth={sw} strokeDasharray={small ? '7 5' : undefined} />
                {!small && sw >= 6 ? <path d={d} fill="none" stroke="#fff" strokeOpacity={0.95} strokeWidth={Math.min(4.5, sw / 3)} strokeLinecap="round" strokeDasharray="0.1 13" className="ys-flow-dots" /> : null}
                <rect x={NX} y={yc - (small ? 2 : Math.min(sw, 22) / 2)} width={wide ? 12 : 8} height={small ? 4 : Math.min(sw, 22)} rx={2} fill={c} />
              </g>
            );
          })}
          {rows.map((r) => {
            if (r.kind !== 's') return null;
            const gr = rows.find((x) => x.kind === 'g' && x.g === r.g)!;
            const x1 = NX + (wide ? 12 : 8);
            const y1 = gr.y + gr.h / 2;
            const y2 = r.y + r.h / 2;
            const sw = Math.max(1.25, Math.min(wide ? 14 : 8, (r.n / Math.max(1, gr.n)) * (wide ? 40 : 20)));
            return (
              <g key={`${r.g}|${r.name}`}>
                <path d={ribbon(x1, y1, SX - 10, y2)} fill="none" stroke={colorOf(r.g)} strokeOpacity={0.3} strokeWidth={sw} />
                <rect x={SX - 10} y={y2 - 1.5} width={6} height={3} rx={1} fill={colorOf(r.g)} />
              </g>
            );
          })}
        </svg>
        {wide ? (
          <div className="absolute flex flex-col items-end justify-center text-right" style={{ left: 0, width: OX - 12, top, height: band }}>
            <p className="font-display text-xl font-bold leading-tight">{origin}</p>
            <p className="mt-0.5 text-sm font-semibold text-muted">{t('wagonsTotal', { n: total })}</p>
          </div>
        ) : null}
        {rows.map((r) => (
          <div key={r.kind === 'g' ? r.g : `${r.g}|${r.name}`} className="absolute right-0 flex items-center" style={{ top: r.y, height: r.h, left: r.kind === 'g' ? NX + (wide ? 22 : 14) : SX }}>
            {r.kind === 'g' ? (
              <button type="button" onClick={() => toggle(r.g)} aria-expanded={open.has(r.g)}
                className={`flex max-w-full items-center gap-2 rounded-full border-2 text-left font-bold ${wide ? 'min-h-11 px-3.5 text-base' : 'min-h-9 px-2.5 text-xs'}`}
                style={{ borderColor: colorOf(r.g), color: colorOf(r.g), background: `${colorOf(r.g)}12` }}>
                <Flag c={r.g in RJU_LABELS || r.g === 'UZ' ? 'UZ' : r.g} />
                <span className="truncate">{gName(r.g)} · {t('vag', { n: r.n })}</span>
                <span className={`shrink-0 font-semibold text-muted ${wide ? 'text-sm' : ''}`}>{open.has(r.g) ? `▾ ${t('close')}` : `▸ ${t('stations', { n: r.stations })}`}</span>
              </button>
            ) : (
              <p className={`flex min-w-0 items-center gap-2 ${wide ? 'text-base' : 'text-xs'}`}>
                {r.country ? <Flag c={r.country} /> : null}
                <b className="font-mono tabular-nums">{r.n}</b>
                <span className="truncate">{r.name}</span>
                {r.arrived ? <span className="shrink-0 font-semibold" style={{ color: AMBER }} title={t('arrivedHint')}>↓{r.arrived}</span> : null}
              </p>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted"><span style={{ color: AMBER }}>↓</span> {t('arrivedHint')}</p>
    </div>
  );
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
          paint: { 'line-color': ['case', ['get', 'sel'], PICK, GREY], 'line-width': ['get', 'w'], 'line-opacity': 0.85, 'line-dasharray': [2, 1.5] } });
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

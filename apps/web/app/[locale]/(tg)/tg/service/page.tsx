'use client';
/**
 * Xizmat profili (ekspeditor, deklarant): biznes xizmatini platformada sotadi (egasi 2026-12-05).
 * Bitta ekran: asosiy ma'lumot, ekspeditor uchun davlatlar / yuklar / vagonlar / yo'nalishlar, ixtiyoriy narx ro'yxati.
 * Saqlangach admin tekshiradi, tasdiqlangach sayt va Mini App'da 0-100 ball bilan chiqadi.
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { HourglassIcon, PlusIcon, SealCheckIcon, TrashIcon, WarningCircleIcon } from '@phosphor-icons/react';
import {
  AGENT_COUNTRIES, AGENT_COUNTRY_LABELS, CARGO_GROUPS, CARGO_GROUP_LABELS, LISTING_LABELS, REGIONS, SERVICE_PRICE_UNITS, WAGON_SOURCES, WAGON_TYPES,
  type AgentCountry, type CargoGroup, type RegionCode, type ServicePriceUnit, type WagonSource, type WagonType,
} from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api, post } from '@/lib/api';
import { haptic, useClosingConfirmation, useTg } from '@/components/tg/TgProvider';
import { BTN, CHIP, Err, INPUT, Skeleton, useLang } from '@/components/tg/bits';
import { useMarketLabels } from '@/components/market/bits';

type SType = 'FORWARDER' | 'DOCS';
type Route = { from: string; to: string; days: string };
type Price = { name: string; sum: string; unit: ServicePriceUnit };
type ScoreInfo = { score: number; parts: { rating: number; complete: number; reply: number; verified: number }; replyHours: number | null } | null;
type Prof = {
  id: string; serviceType: string; title: string; description: string; regions: string[]; experienceYears: number | null; status: string; reviewNote?: string | null;
  details: { countries?: AgentCountry[]; cargo?: CargoGroup[]; wagonTypes?: WagonType[]; wagonSource?: WagonSource; routes?: { from: string; to: string; days?: number }[] };
  prices: { name: string; priceTiyin: number; unit: ServicePriceUnit }[]; ratingAvg?: number | null; ratingCount?: number; scoreInfo?: ScoreInfo;
};

const toggle = <T,>(a: T[], v: T) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]);

function Chips<T extends string>({ all, on, label, set }: { all: readonly T[]; on: T[]; label: (v: T) => string; set: (v: T[]) => void }) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {all.map((v) => <button key={v} type="button" aria-pressed={on.includes(v)} onClick={() => { haptic(); set(toggle(on, v)); }} className={CHIP(on.includes(v))}>{label(v)}</button>)}
    </div>
  );
}
function Block({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-white p-4">
      <h2 className="text-sm font-bold">{title}</h2>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
      <div className="mt-2">{children}</div>
    </section>
  );
}

export default function TgServicePage() {
  const t = useTranslations('tg.service');
  const lang = useLang();
  const L = useMarketLabels();
  const { me } = useTg();
  const kinds = me?.bizKinds ?? [];
  const types: SType[] = [...(kinds.includes('FORWARDER') || !kinds.includes('DECLARANT') ? ['FORWARDER' as const] : []), ...(kinds.includes('DECLARANT') ? ['DOCS' as const] : [])];
  const [type, setType] = useState<SType>(types[0] ?? 'FORWARDER');
  const [list, setList] = useState<Prof[] | undefined>(undefined);
  const [edit, setEdit] = useState(false);

  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [regions, setRegions] = useState<RegionCode[]>([]);
  const [exp, setExp] = useState('');
  const [countries, setCountries] = useState<AgentCountry[]>([]);
  const [cargo, setCargo] = useState<CargoGroup[]>([]);
  const [wagons, setWagons] = useState<WagonType[]>([]);
  const [source, setSource] = useState<WagonSource | ''>('');
  const [routes, setRoutes] = useState<Route[]>([]);
  const [prices, setPrices] = useState<Price[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);

  const load = () => api<{ items: Prof[] }>('/services/profiles/mine').then((r) => setList(r.items)).catch(() => setList([]));
  useEffect(() => { void load(); }, []);
  const cur = list?.find((p) => p.serviceType === type) ?? null;
  useClosingConfirmation((edit || !cur) && !!(title || desc) && !busy);

  // Mavjud profil formaga yuklanadi
  useEffect(() => {
    if (!list) return;
    const p = list.find((x) => x.serviceType === type);
    setTitle(p?.title ?? ''); setDesc(p?.description ?? ''); setRegions((p?.regions ?? []) as RegionCode[]); setExp(p?.experienceYears != null ? String(p.experienceYears) : '');
    const d = p?.details ?? {};
    setCountries(d.countries ?? []); setCargo(d.cargo ?? []); setWagons(d.wagonTypes ?? []); setSource(d.wagonSource ?? '');
    setRoutes((d.routes ?? []).map((r) => ({ from: r.from, to: r.to, days: r.days ? String(r.days) : '' })));
    setPrices((p?.prices ?? []).map((x) => ({ name: x.name, sum: String(Math.round(x.priceTiyin / 100)), unit: x.unit })));
    setEdit(!p || p.status === 'REJECTED'); setTried(false); setFail(null);
  }, [list, type]);

  const errs = {
    title: title.trim().length < 3 ? t('errTitle') : null,
    desc: desc.trim().length < 20 ? t('errDesc') : null,
  };
  const fw = type === 'FORWARDER';

  async function submit() {
    setTried(true); setFail(null);
    if (errs.title || errs.desc) { haptic('medium'); return; }
    setBusy(true);
    const body = {
      title: title.trim(), description: desc.trim(), regions, experienceYears: exp ? Math.min(60, Number(exp)) : undefined, contactPhone: me?.phone ?? undefined,
      details: fw ? { countries, cargo, wagonTypes: wagons, wagonSource: source || undefined, routes: routes.map((r) => ({ from: r.from, to: r.to, days: r.days ? Number(r.days) : undefined })) } : {},
      prices: prices.filter((p) => p.name.trim() && Number(p.sum) > 0).map((p) => ({ name: p.name.trim(), priceTiyin: Math.round(Number(p.sum) * 100), unit: p.unit })),
    };
    try {
      if (cur) await api(`/services/profiles/${cur.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      else await post('/services/profiles', { ...body, serviceType: type });
      haptic('medium'); await load();
    } catch (e) {
      const code = e instanceof ApiError ? String(e.body?.code ?? '') : '';
      setFail(code === 'PROFILE_BLOCKED' ? t('errBlocked') : code === 'RATE_LIMITED' ? t('errRate') : t('errSave'));
    } finally { setBusy(false); }
  }

  if (!list) return <main id="main" className="mx-auto max-w-md px-4 pt-4"><Skeleton /></main>;

  const tabs = types.length > 1 ? (
    <div className="mt-3 flex gap-1.5">{types.map((x) => <button key={x} type="button" aria-pressed={type === x} onClick={() => { haptic(); setType(x); }} className={CHIP(type === x)}>{L.service[x]}</button>)}</div>
  ) : null;

  // Holat ekrani: tekshiruvda yoki tasdiqlangan; ball va uni oshirish yo'llari
  if (cur && !edit) {
    const s = cur.scoreInfo;
    const ok = cur.status === 'ACTIVE' || cur.status === 'HIDDEN';
    const tips = s ? ([
      s.parts.complete < 20 && 'tipComplete', s.parts.reply < 16 && 'tipReply', s.parts.verified === 0 && 'tipVerified', (cur.ratingCount ?? 0) < 5 && 'tipRating',
    ].filter(Boolean) as string[]) : [];
    return (
      <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
        <h1 className="font-display text-xl font-bold">{t('title')}</h1>
        {tabs}
        <div className="mt-4 rounded-card border border-line bg-white p-4">
          <div className="flex items-center gap-3">
            <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-teal text-white' : cur.status === 'BLOCKED' ? 'bg-red-100 text-red-700' : 'bg-amber-soft text-amber-ink'}`}>
              {ok ? <SealCheckIcon size={26} weight="fill" aria-hidden="true" /> : cur.status === 'BLOCKED' ? <WarningCircleIcon size={26} weight="fill" aria-hidden="true" /> : <HourglassIcon size={24} weight="bold" aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <p className="font-semibold">{cur.title}</p>
              <p className="text-xs text-muted">{t(`status.${cur.status}`)}</p>
            </div>
          </div>
          {s ? (
            <div className="mt-4">
              <div className="flex items-baseline justify-between"><span className="text-sm font-semibold">{t('score')}</span><span className="font-display text-2xl font-bold text-teal-ink">{s.score}<span className="text-sm text-muted">/100</span></span></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-teal" style={{ width: `${s.score}%` }} /></div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                {(['rating', 'complete', 'reply', 'verified'] as const).map((k) => (
                  <div key={k} className="rounded-xl bg-paper px-3 py-2"><dt className="text-muted">{t(`part.${k}`)}</dt><dd className="font-semibold">{s.parts[k]} / {({ rating: 50, complete: 20, reply: 20, verified: 10 })[k]}</dd></div>
                ))}
              </dl>
              {tips.length ? <ul className="mt-3 space-y-1 text-xs text-muted">{tips.map((k) => <li key={k}>• {t(k)}</li>)}</ul> : null}
            </div>
          ) : null}
        </div>
        {cur.status !== 'BLOCKED' ? <button type="button" onClick={() => { haptic(); setEdit(true); }} className={`${BTN} mt-4`}>{t('edit')}</button> : null}
        {cur.status === 'ACTIVE' ? <Link href={`/services/${cur.id}`} className="mt-3 flex min-h-11 items-center justify-center text-sm font-semibold text-teal-ink">{t('open')}</Link> : null}
      </main>
    );
  }

  const unitLabel = (u: ServicePriceUnit) => t(`unit.${u}`);
  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <h1 className="font-display text-xl font-bold">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('lead')}</p>
      {tabs}
      {cur?.status === 'REJECTED' && cur.reviewNote ? <div className="mt-3"><Err>{t('rejected')}: {cur.reviewNote}</Err></div> : null}

      <div className="mt-4 space-y-3">
        <Block title={t('main')}>
          <div className="space-y-3">
            <label className="block"><span className="text-xs font-semibold text-muted">{t('name')}</span>
              <input className={`${INPUT} mt-1`} value={title} maxLength={120} placeholder={t(fw ? 'namePhF' : 'namePhD')} onChange={(e) => setTitle(e.target.value)} />
              {tried && errs.title ? <span className="mt-1 block text-xs text-red-700">{errs.title}</span> : null}
            </label>
            <label className="block"><span className="text-xs font-semibold text-muted">{t('desc')}</span>
              <textarea className={`${INPUT} mt-1 min-h-24`} value={desc} maxLength={2000} placeholder={t(fw ? 'descPhF' : 'descPhD')} onChange={(e) => setDesc(e.target.value)} />
              {tried && errs.desc ? <span className="mt-1 block text-xs text-red-700">{errs.desc}</span> : null}
            </label>
            <label className="block"><span className="text-xs font-semibold text-muted">{t('exp')}</span>
              <input className={`${INPUT} mt-1 w-28`} value={exp} inputMode="numeric" placeholder="5" onChange={(e) => setExp(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            </label>
          </div>
        </Block>

        <Block title={t('regions')} hint={t('regionsHint')}>
          <Chips all={REGIONS} on={regions} label={(r) => L.region(r)} set={setRegions} />
        </Block>

        {fw ? (
          <>
            <Block title={t('countries')} hint={t('countriesHint')}><Chips all={AGENT_COUNTRIES} on={countries} label={(c) => AGENT_COUNTRY_LABELS[lang][c]} set={setCountries} /></Block>
            <Block title={t('cargo')}><Chips all={CARGO_GROUPS} on={cargo} label={(c) => CARGO_GROUP_LABELS[lang][c]} set={setCargo} /></Block>
            <Block title={t('wagons')} hint={t('wagonsHint')}>
              <Chips all={WAGON_TYPES} on={wagons} label={(w) => LISTING_LABELS[lang].wagonType[w]} set={setWagons} />
              <p className="mt-3 text-xs font-semibold text-muted">{t('source')}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {WAGON_SOURCES.map((s) => <button key={s} type="button" aria-pressed={source === s} onClick={() => { haptic(); setSource(source === s ? '' : s); }} className={CHIP(source === s)}>{t(`src.${s}`)}</button>)}
              </div>
            </Block>
            <Block title={t('routes')} hint={t('routesHint')}>
              <div className="space-y-2">
                {routes.map((r, i) => (
                  <div key={i} className="grid grid-cols-[1fr_1fr_4rem_2.75rem] gap-1.5">
                    <input className={INPUT} aria-label={t('from')} placeholder={t('from')} value={r.from} maxLength={60} onChange={(e) => setRoutes(routes.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
                    <input className={INPUT} aria-label={t('to')} placeholder={t('to')} value={r.to} maxLength={60} onChange={(e) => setRoutes(routes.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
                    <input className={`${INPUT} px-2 text-center`} aria-label={t('days')} placeholder={t('daysPh')} inputMode="numeric" value={r.days} onChange={(e) => setRoutes(routes.map((x, j) => (j === i ? { ...x, days: e.target.value.replace(/\D/g, '').slice(0, 2) } : x)))} />
                    <button type="button" aria-label={t('remove')} onClick={() => setRoutes(routes.filter((_, j) => j !== i))} className="flex items-center justify-center rounded-xl border border-line text-muted"><TrashIcon size={18} aria-hidden="true" /></button>
                  </div>
                ))}
                {routes.length < 10 ? <button type="button" onClick={() => { haptic(); setRoutes([...routes, { from: '', to: '', days: '' }]); }} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-teal-ink"><PlusIcon size={16} aria-hidden="true" />{t('addRoute')}</button> : null}
              </div>
            </Block>
          </>
        ) : null}

        <Block title={t('prices')} hint={t('pricesHint')}>
          <div className="space-y-2">
            {prices.map((p, i) => (
              <div key={i} className="space-y-1.5 rounded-xl bg-paper p-2">
                <div className="flex gap-1.5">
                  <input className={INPUT} aria-label={t('priceName')} placeholder={t(fw ? 'priceNamePhF' : 'priceNamePhD')} value={p.name} maxLength={80} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                  <button type="button" aria-label={t('remove')} onClick={() => setPrices(prices.filter((_, j) => j !== i))} className="flex w-11 shrink-0 items-center justify-center rounded-xl border border-line text-muted"><TrashIcon size={18} aria-hidden="true" /></button>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-1.5">
                  <input className={`${INPUT} font-mono`} aria-label={t('priceSum')} placeholder={t('priceSum')} inputMode="numeric" value={p.sum} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, sum: e.target.value.replace(/\D/g, '').slice(0, 12) } : x)))} />
                  <select className={INPUT} aria-label={t('priceUnit')} value={p.unit} onChange={(e) => setPrices(prices.map((x, j) => (j === i ? { ...x, unit: e.target.value as ServicePriceUnit } : x)))}>
                    {SERVICE_PRICE_UNITS.map((u) => <option key={u} value={u}>{unitLabel(u)}</option>)}
                  </select>
                </div>
              </div>
            ))}
            {prices.length < 20 ? <button type="button" onClick={() => { haptic(); setPrices([...prices, { name: '', sum: '', unit: fw ? 'WAGON' : 'DOC' }]); }} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-teal-ink"><PlusIcon size={16} aria-hidden="true" />{t('addPrice')}</button> : null}
          </div>
        </Block>

        {fail ? <Err>{fail}</Err> : null}
        <button type="button" disabled={busy} onClick={() => void submit()} className={BTN}>{busy ? t('saving') : cur ? t('save') : t('submit')}</button>
        <p className="text-center text-xs text-muted">{t('after')}</p>
      </div>
    </main>
  );
}

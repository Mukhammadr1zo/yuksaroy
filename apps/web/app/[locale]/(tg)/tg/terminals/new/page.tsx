'use client';
/**
 * Mini App: "Terminalimni qo'shish" (egasi qarori 2026-12-05, OLX modeli).
 *
 * Terminal egasi hamma ma'lumotni o'zi kiritadi: nom, stansiya (viloyat stansiyadan), xizmatlar, narxlar,
 * telefon, rasm, ish vaqti. Yuborilgach terminal PENDING bo'ladi va admin moderatsiyasiga tushadi;
 * admin tasdiqlagach sayt va Mini App da ko'rinadi. Egasi kiritmagan terminal ochiq joyda yo'q.
 *
 * Reestrda bor terminal: stansiya tanlangach shu stansiyadagi egasiz yozuvlar chiqadi va egasi "Bu meniki"
 * deb da'vo qiladi (mavjud da'vo oqimi). Da'vo tasdiqlangach terminal qoralama bo'lib shu yerda ochiladi,
 * egasi to'ldirib moderatsiyaga yuboradi.
 *
 * Yuborish ketma-ketligi: tashkilot (yo'q bo'lsa ochiladi) -> POST/PATCH /terminals -> PUT services ->
 * POST tariffs (o'zgargan narxlar). Server "ACTIVE" so'rovini o'zi PENDING ga aylantiradi.
 */
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CheckCircleIcon, StorefrontIcon } from '@phosphor-icons/react';
import { SERVICE_CODES, TERMINAL_KINDS, type ServiceCode, type TariffUnit, type TerminalKind } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { api, ApiError, post } from '@/lib/api';
import type { Membership, MyTerminal } from '@/lib/types-kabinet';
import type { WeekHours } from '@/lib/types';
import { StationSearch, type StationPick } from '@/components/catalog/StationSearch';
import { PhotoUpload } from '@/components/kabinet/PhotoUpload';
import { haptic } from '@/components/tg/TgProvider';
import { BTN, BTN_GHOST, CARD, CHIP, Err, INPUT, Skeleton } from '@/components/tg/bits';

type Claimable = { id: string; name: string; kind: TerminalKind; claimStatus: string; registryNo: number | null; ownerNameRaw: string | null };
/** Narx maydonlari: xizmat, birlik. So'mda kiritiladi, tiyinda yuboriladi. */
const PRICES: { code: ServiceCode; unit: TariffUnit }[] = [
  { code: 'UNLOAD', unit: 'PER_TON' }, { code: 'LOAD', unit: 'PER_TON' }, { code: 'STORAGE', unit: 'PER_DAY' },
];
const WORK: [string, string][] = [['08:00', '18:00']];
const HOURS: WeekHours = { mon: WORK, tue: WORK, wed: WORK, thu: WORK, fri: WORK, sat: WORK, sun: [] };
/** Temir yo'l pasporti (faqat temir yo'l terminalida): egasi to'ldiradi, ochiq sahifada temir yo'l kartasi. */
type Rail = { lengthM: string; trackCount: string; capacityWagons: string; loadCapacity: string; unloadCapacity: string; loadFront: string; unloadFront: string; equipment: string; locoType: '' | 'RAILWAY' | 'PRIVATE' };
const NO_RAIL: Rail = { lengthM: '', trackCount: '', capacityWagons: '', loadCapacity: '', unloadCapacity: '', loadFront: '', unloadFront: '', equipment: '', locoType: '' };
const RAIL_NUM = ['lengthM', 'trackCount', 'capacityWagons', 'loadCapacity', 'unloadCapacity'] as const;
const RAIL_TEXT = ['loadFront', 'unloadFront', 'equipment'] as const;
const numOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.round(Number(v))));
const isTerminalOrg = (m: Membership) => (m.org.kinds?.length ? m.org.kinds : [m.org.kind]).includes('TERMINAL');
const somOf = (t: MyTerminal | null, code: ServiceCode, unit: TariffUnit) => {
  const x = t?.tariffs.find((r) => r.serviceCode === code && r.unit === unit && !r.cargoGroupCode);
  return x ? String(Math.round(x.priceTiyin / 100)) : '';
};

export default function TgAddTerminal() {
  const t = useTranslations('tg.addTerminal');
  const tk = useTranslations('kind');
  const ts = useTranslations('service');
  const tst = useTranslations('terminalsAdmin.status');
  const [mine, setMine] = useState<MyTerminal[] | null>(null);
  const [orgs, setOrgs] = useState<Membership[] | null>(null);
  const [edit, setEdit] = useState<MyTerminal | null>(null);
  const [orgName, setOrgName] = useState('');
  const [station, setStation] = useState<StationPick | null>(null);
  const [claimables, setClaimables] = useState<Claimable[] | null>(null);
  const [claimFor, setClaimFor] = useState<string | null>(null);
  const [claimNote, setClaimNote] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<TerminalKind>('MULTI');
  const [services, setServices] = useState<ServiceCode[]>(['UNLOAD', 'LOAD']);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [is24h, setIs24h] = useState(false);
  const [rail, setRail] = useState<Rail>(NO_RAIL);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<'sent' | 'claimed' | null>(null);

  useEffect(() => {
    api<MyTerminal[]>('/terminals/mine?claims=1').then(setMine).catch(() => setMine([]));
    api<Membership[]>('/orgs/mine').then((ms) => setOrgs(ms.filter(isTerminalOrg))).catch(() => setOrgs([]));
  }, []);

  // ?id=: o'z terminalini tahrirlash (qoralama, rad etilgan yoki da'vosi tasdiqlangan reestr yozuvi)
  useEffect(() => {
    if (!mine) return;
    const id = new URLSearchParams(window.location.search).get('id');
    const x = id ? mine.find((m) => m.id === id && m.orgId) ?? null : null;
    if (!x) return;
    setEdit(x); setName(x.name); setKind(x.kind); setStation(x.station ? { id: x.station.id, esrCode: x.station.esrCode, nameUz: x.station.nameUz, rju: x.station.rju } : null);
    setServices(x.services.filter((s) => s.isEnabled).map((s) => s.serviceCode));
    setPrices(Object.fromEntries(PRICES.map((p) => [p.code, somOf(x, p.code, p.unit)])));
    setPhone(x.phone ?? ''); setAddress(x.address ?? ''); setPhotos(x.photos); setIs24h(x.is24h);
    const r = x.rail;
    if (r) setRail({
      lengthM: r.lengthM != null ? String(r.lengthM) : '', trackCount: r.trackCount != null ? String(r.trackCount) : '', capacityWagons: r.capacityWagons != null ? String(r.capacityWagons) : '',
      loadCapacity: r.loadCapacity ? String(r.loadCapacity) : '', unloadCapacity: r.unloadCapacity ? String(r.unloadCapacity) : '',
      loadFront: r.loadFront ?? '', unloadFront: r.unloadFront ?? '', equipment: r.equipment ?? '', locoType: r.locoType === 'RAILWAY' || r.locoType === 'PRIVATE' ? r.locoType : '',
    });
  }, [mine]);

  // Yangi terminalda stansiya tanlangach: reestrda shu stansiyada egasiz yozuv bormi (da'vo uchun)
  useEffect(() => {
    setClaimables(null); setClaimFor(null);
    if (edit || !station?.id) return;
    api<Claimable[]>(`/terminals/claimable?station=${encodeURIComponent(station.id)}`).then(setClaimables).catch(() => setClaimables([]));
  }, [station?.id, edit]);

  const needOrg = !edit && orgs !== null && orgs.length === 0;
  const orgId = edit?.orgId ?? orgs?.[0]?.orgId ?? null;
  const valid = name.trim().length >= 2 && !!station && services.length > 0 && (!needOrg || orgName.trim().length >= 2);
  const toggle = (s: ServiceCode) => { haptic(); setServices((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s])); };

  async function claim(id: string) {
    if (claimNote.trim().length < 10) { setErr(t('err.note')); return; }
    setBusy(true); setErr(null);
    try { await post(`/terminals/${id}/claim`, { note: claimNote.trim() }); setDone('claimed'); }
    catch (e) { setErr(e instanceof ApiError ? t.has(`err.${e.body?.code}`) ? t(`err.${e.body.code}`) : t('err.failed') : t('err.failed')); }
    finally { setBusy(false); }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    haptic('medium');
    setBusy(true); setErr(null);
    try {
      let org = orgId;
      if (!org) org = (await post<{ id: string }>('/orgs', { name: orgName.trim(), kinds: ['TERMINAL'] })).id;
      const body = {
        stationId: station!.id, kind, name: name.trim(), phone: phone.trim() || null, address: address.trim() || null, photos, is24h,
        ...(is24h ? {} : { hours: edit?.hours ?? HOURS }),
        // Temir yo'l pasporti faqat temir yo'l terminalida (front, sig'im, bir vaqtda yuklash/tushirish)
        ...(kind === 'RAIL' ? {
          ...Object.fromEntries(RAIL_NUM.map((k) => [k, k === 'loadCapacity' || k === 'unloadCapacity' ? numOrNull(rail[k]) ?? 0 : numOrNull(rail[k])])),
          ...Object.fromEntries(RAIL_TEXT.map((k) => [k, rail[k].trim() || null])),
          locoType: rail.locoType || null,
        } : {}),
        // Server moderatsiyaga yuboradi (PENDING); admin tasdiqlagach ochiq
        status: 'ACTIVE',
      };
      const rec = edit
        ? await api<MyTerminal>(`/terminals/${edit.id}`, { method: 'PATCH', body: JSON.stringify(body) })
        : await post<MyTerminal>('/terminals', { ...body, orgId: org });
      await api(`/terminals/${rec.id}/services`, { method: 'PUT', body: JSON.stringify({ services: services.map((s) => ({ serviceCode: s, isEnabled: true, leadTimeMin: 0 })) }) });
      for (const p of PRICES) {
        const v = Number((prices[p.code] ?? '').replace(/\s/g, ''));
        if (!services.includes(p.code) || !Number.isFinite(v) || v <= 0 || String(v) === somOf(edit, p.code, p.unit)) continue;
        await post(`/terminals/${rec.id}/tariffs`, { serviceCode: p.code, unit: p.unit, priceTiyin: Math.round(v * 100) });
      }
      setDone('sent');
    } catch (e2) {
      setErr(e2 instanceof ApiError && t.has(`err.${e2.body?.code}`) ? t(`err.${e2.body.code}`) : t('err.failed'));
    } finally { setBusy(false); }
  }

  const pending = useMemo(() => (mine ?? []).filter((m) => m.orgId), [mine]);

  if (done) {
    return (
      <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-6 text-center">
        <CheckCircleIcon size={48} weight="duotone" className="mx-auto text-teal" aria-hidden="true" />
        <h1 className="font-display mt-3 text-xl font-bold">{t(done === 'sent' ? 'sentTitle' : 'claimedTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{t(done === 'sent' ? 'sentLead' : 'claimedLead')}</p>
        <Link href="/tg" className={`${BTN_GHOST} mt-6`}>{t('home')}</Link>
      </main>
    );
  }

  if (mine === null || orgs === null) return <main id="main" className="mx-auto max-w-md px-4 pt-4"><Skeleton n={4} /></main>;

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-28 pt-4">
      <h1 className="font-display flex items-center gap-2 text-xl font-bold"><StorefrontIcon size={24} weight="duotone" className="text-teal" aria-hidden="true" />{edit ? t('titleEdit') : t('title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('lead')}</p>

      {/* O'z terminallari va holati: moderatsiyada, qoralama, faol */}
      {pending.length && !edit ? (
        <section className="mt-4">
          <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">{t('mine')}</h2>
          <ul className="space-y-2">
            {pending.map((m) => (
              <li key={m.id}>
                <a href={`?id=${m.id}`} className={`${CARD} flex items-center justify-between gap-3 p-3 active:bg-sand`}>
                  <span className="min-w-0 truncate font-semibold">{m.name}</span>
                  <span className="shrink-0 rounded-full bg-sand px-2.5 py-0.5 text-xs font-semibold">{tst(m.status)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {edit?.status === 'PENDING' ? <p className="mt-3 rounded-xl bg-amber-soft px-3 py-2 text-sm text-amber-ink">{t('pendingNote')}</p> : null}

      <form onSubmit={submit} className="mt-4 space-y-4">
        <label className="block">
          <span className="text-sm font-semibold">{t('station')}</span>
          <div className="mt-1"><StationSearch value={station} onChange={setStation} hideCode inputClassName={INPUT} placeholder={t('stationPh')} /></div>
        </label>

        {/* Reestrda shu stansiyada egasiz terminal bo'lsa: "Bu meniki" (da'vo) */}
        {claimables && claimables.length ? (
          <section className={`${CARD} p-3`}>
            <p className="text-sm font-semibold">{t('claimTitle', { n: claimables.length })}</p>
            <p className="mt-0.5 text-xs text-muted">{t('claimLead')}</p>
            <ul className="mt-2 space-y-2">
              {claimables.map((c) => (
                <li key={c.id} className="rounded-xl border border-line p-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 text-sm"><span className="block font-semibold">{c.name}</span>{c.ownerNameRaw ? <span className="block text-xs text-muted">{c.ownerNameRaw}</span> : null}</span>
                    {c.claimStatus === 'PENDING'
                      ? <span className="shrink-0 text-xs text-muted">{t('claimPending')}</span>
                      : <button type="button" onClick={() => { haptic(); setClaimFor(c.id); setErr(null); }} className="shrink-0 rounded-full border border-teal px-3 py-1.5 text-xs font-semibold text-teal-ink">{t('claimMine')}</button>}
                  </div>
                  {claimFor === c.id ? (
                    <div className="mt-2 space-y-2">
                      <textarea value={claimNote} onChange={(e) => setClaimNote(e.target.value)} rows={3} maxLength={500} placeholder={t('claimNotePh')} className={INPUT} />
                      <button type="button" disabled={busy} onClick={() => claim(c.id)} className={BTN}>{busy ? t('sending') : t('claimSend')}</button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">{t('claimOr')}</p>
          </section>
        ) : null}

        {needOrg ? (
          <label className="block">
            <span className="text-sm font-semibold">{t('org')}</span>
            <input value={orgName} onChange={(e) => setOrgName(e.target.value)} maxLength={120} placeholder={t('orgPh')} className={`${INPUT} mt-1`} />
            <span className="mt-1 block text-xs text-muted">{t('orgHint')}</span>
          </label>
        ) : null}

        <label className="block">
          <span className="text-sm font-semibold">{t('name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder={t('namePh')} className={`${INPUT} mt-1`} />
        </label>

        <fieldset>
          <legend className="text-sm font-semibold">{t('kind')}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {TERMINAL_KINDS.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { haptic(); setKind(k); }} className={CHIP(kind === k)}>{tk(k)}</button>)}
          </div>
        </fieldset>

        {kind === 'RAIL' ? (
          <fieldset className={`${CARD} space-y-3 p-3`}>
            <legend className="px-1 text-sm font-semibold">{t('rail.title')}</legend>
            <p className="text-xs text-muted">{t('rail.lead')}</p>
            <div className="grid grid-cols-2 gap-2">
              {RAIL_NUM.map((k) => (
                <label key={k} className="block">
                  <span className="text-xs font-semibold">{t(`rail.${k}`)}</span>
                  <input inputMode="numeric" value={rail[k]} onChange={(e) => setRail((r) => ({ ...r, [k]: e.target.value.replace(/[^0-9]/g, '') }))} placeholder="0" className={`${INPUT} mt-1 font-mono tabular-nums`} />
                </label>
              ))}
            </div>
            {RAIL_TEXT.map((k) => (
              <label key={k} className="block">
                <span className="text-xs font-semibold">{t(`rail.${k}`)}</span>
                <input value={rail[k]} onChange={(e) => setRail((r) => ({ ...r, [k]: e.target.value }))} maxLength={k === 'equipment' ? 500 : 120} placeholder={t(`rail.${k}Ph`)} className={`${INPUT} mt-1`} />
              </label>
            ))}
            <div>
              <span className="text-xs font-semibold">{t('rail.locoType')}</span>
              <div className="mt-1 flex flex-wrap gap-2">
                {(['RAILWAY', 'PRIVATE'] as const).map((v) => <button key={v} type="button" aria-pressed={rail.locoType === v} onClick={() => { haptic(); setRail((r) => ({ ...r, locoType: r.locoType === v ? '' : v })); }} className={CHIP(rail.locoType === v)}>{t(`rail.loco${v}`)}</button>)}
              </div>
            </div>
          </fieldset>
        ) : null}

        <fieldset>
          <legend className="text-sm font-semibold">{t('services')}</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {SERVICE_CODES.map((s) => <button key={s} type="button" aria-pressed={services.includes(s)} onClick={() => toggle(s)} className={CHIP(services.includes(s))}>{ts(s)}</button>)}
          </div>
        </fieldset>

        {PRICES.some((p) => services.includes(p.code)) ? (
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold">{t('prices')}</legend>
            {PRICES.filter((p) => services.includes(p.code)).map((p) => (
              <label key={p.code} className="flex items-center gap-2">
                <span className="w-28 shrink-0 text-sm">{ts(p.code)}</span>
                <input inputMode="numeric" value={prices[p.code] ?? ''} onChange={(e) => setPrices((x) => ({ ...x, [p.code]: e.target.value.replace(/[^\d\s]/g, '') }))} placeholder="0" className={`${INPUT} font-mono tabular-nums`} />
                <span className="shrink-0 text-xs text-muted">{t(p.unit === 'PER_DAY' ? 'perDay' : 'perTon')}</span>
              </label>
            ))}
            <p className="text-xs text-muted">{t('pricesHint')}</p>
          </fieldset>
        ) : null}

        <label className="block">
          <span className="text-sm font-semibold">{t('phone')}</span>
          <input type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} placeholder="+998 90 123 45 67" className={`${INPUT} mt-1 font-mono`} />
          <span className="mt-1 block text-xs text-muted">{t('phoneHint')}</span>
        </label>

        <label className="block">
          <span className="text-sm font-semibold">{t('address')}</span>
          <input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={300} placeholder={t('addressPh')} className={`${INPUT} mt-1`} />
        </label>

        <div>
          <span className="text-sm font-semibold">{t('photos')}</span>
          <div className="mt-1"><PhotoUpload photos={photos} onChange={setPhotos} max={6} /></div>
        </div>

        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" checked={is24h} onChange={(e) => setIs24h(e.target.checked)} className="h-5 w-5 accent-teal" />
          <span className="text-sm">{t('is24h')}</span>
        </label>
        {!is24h ? <p className="-mt-2 text-xs text-muted">{t('hoursHint')}</p> : null}

        {err ? <Err>{err}</Err> : null}
        <button type="submit" disabled={!valid || busy || !!claimFor} className={BTN}>{busy ? t('sending') : t('submit')}</button>
        <p className="text-center text-xs text-muted">{t('submitHint')}</p>
      </form>
    </main>
  );
}

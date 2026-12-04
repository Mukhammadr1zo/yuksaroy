'use client';
/**
 * Kompaniya: biznesni minimal qadam bilan joylash (egasi 2026-12-05). Bitta ekran: nomi, STIR, viloyat, manzil;
 * bank rekvizitlari ixtiyoriy va yashirin. "Saqlash va tasdiqqa yuborish" tashkilotni ochadi (yoki yangilaydi) va
 * darhol admin tekshiruviga yuboradi (hujjat shart emas: admin STIR ni reestrda tekshiradi).
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { CaretDownIcon, CheckCircleIcon, HourglassIcon, SealCheckIcon } from '@phosphor-icons/react';
import { REGIONS, cleanRequisites, type RegionCode } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api, post } from '@/lib/api';
import { haptic, useClosingConfirmation, useTg } from '@/components/tg/TgProvider';
import { BTN, CHIP, Err, INPUT, Skeleton } from '@/components/tg/bits';
import { useMarketLabels } from '@/components/market/bits';

type Org = { id: string; name: string; stir: string | null; phone: string | null; address: string | null; regionCode: string | null; kycStatus: string; kycNote: string | null; requisites?: Record<string, string> | null };
type Mem = { isOwner: boolean; org: Org };

function F({ label, err, hint, children }: { label: string; err?: string | null; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="mt-1 block">{children}</span>
      {err ? <span className="mt-1 block text-xs text-red-700">{err}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export default function TgCompanyPage() {
  const t = useTranslations('tg.company');
  const { me } = useTg();
  const L = useMarketLabels();
  const [org, setOrg] = useState<Org | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [stir, setStir] = useState('');
  const [region, setRegion] = useState<RegionCode | ''>('');
  const [address, setAddress] = useState('');
  const [bankOpen, setBankOpen] = useState(false);
  const [director, setDirector] = useState('');
  const [bankName, setBankName] = useState('');
  const [mfo, setMfo] = useState('');
  const [account, setAccount] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  useClosingConfirmation(!!(name || stir) && !sent && !busy);

  useEffect(() => {
    api<Mem[]>('/orgs/mine').then((r) => {
      const o = (r.find((m) => m.isOwner) ?? r[0])?.org ?? null;
      setOrg(o);
      if (o) {
        setName(o.name); setStir(o.stir ?? ''); setRegion((o.regionCode as RegionCode) ?? ''); setAddress(o.address ?? '');
        const q = o.requisites ?? {};
        setDirector(q.director ?? ''); setBankName(q.bankName ?? ''); setMfo(q.mfo ?? ''); setAccount(q.account ?? '');
        if (q.bankName || q.account) setBankOpen(true);
      }
    }).catch(() => setOrg(null));
  }, []);

  const req = cleanRequisites({ director, bankName, mfo, account });
  const errs: Record<string, string | null> = {
    name: name.trim().length < 2 ? t('errName') : null,
    stir: !/^\d{9}$/.test(stir) ? t('errStir') : null,
    region: !region ? t('errRegion') : null,
    mfo: req.errors.mfo ? t('errMfo') : null,
    account: req.errors.account ? t('errAccount') : null,
  };
  const show = (k: string) => (tried ? errs[k] : null);

  async function submit() {
    setTried(true); setFail(null);
    if (Object.values(errs).some(Boolean)) { haptic('medium'); if (errs.mfo || errs.account) setBankOpen(true); return; }
    setBusy(true);
    const kinds = (me?.bizKinds?.length ? me.bizKinds : ['SHIPPER']);
    const body = { name: name.trim(), stir, regionCode: region, address: address.trim() || undefined, phone: me?.phone ?? undefined, requisites: req.value };
    try {
      const o = org ? await api<Org>(`/orgs/${org.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : await post<Org>('/orgs', { ...body, kinds });
      if (o.kycStatus === 'NONE' || o.kycStatus === 'REJECTED') await post(`/orgs/${o.id}/kyc/request`, { files: [] });
      haptic('medium'); setSent(true);
    } catch (e) {
      const code = e instanceof ApiError ? String(e.body?.code ?? '') : '';
      setFail(code === 'STIR_TAKEN' ? t('errTaken') : code === 'INVALID_STIR' ? t('errStir') : t('errSave'));
    } finally { setBusy(false); }
  }

  if (org === undefined) return <main id="main" className="mx-auto max-w-md px-4 pt-4"><Skeleton /></main>;
  if (sent || org?.kycStatus === 'PENDING' || org?.kycStatus === 'VERIFIED') {
    const ok = org?.kycStatus === 'VERIFIED' && !sent;
    return (
      <main id="main" className="mx-auto max-w-md px-5 pb-8 pt-10 text-center">
        <span className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${ok ? 'bg-teal text-white' : 'bg-amber-soft text-amber-ink'}`}>
          {ok ? <SealCheckIcon size={34} weight="fill" aria-hidden="true" /> : sent ? <CheckCircleIcon size={34} weight="fill" aria-hidden="true" /> : <HourglassIcon size={32} weight="bold" aria-hidden="true" />}
        </span>
        <h1 className="font-display mt-4 text-2xl font-bold">{ok ? t('verifiedTitle') : t('sentTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{ok ? t('verifiedBody') : t('sentBody')}</p>
        {org ? <p className="mt-4 text-sm font-semibold">{org.name} · {org.stir}</p> : null}
        <Link href="/tg" onClick={() => haptic()} className={`${BTN} mt-6`}>{t('home')}</Link>
        {!sent ? <button type="button" onClick={() => setOrg({ ...org!, kycStatus: 'EDIT' })} className="mt-3 min-h-11 text-sm font-semibold text-teal-ink">{t('edit')}</button> : null}
      </main>
    );
  }

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <h1 className="font-display text-xl font-bold">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('lead')}</p>
      {org?.kycStatus === 'REJECTED' && org.kycNote ? <div className="mt-3"><Err>{t('rejected')}: {org.kycNote}</Err></div> : null}

      <div className="mt-4 space-y-4">
        <F label={t('name')} err={show('name')}><input className={INPUT} value={name} maxLength={120} placeholder={t('namePh')} onChange={(e) => setName(e.target.value)} /></F>
        <F label={t('stir')} err={show('stir')} hint={t('stirHint')}><input className={`${INPUT} font-mono tracking-wider`} value={stir} inputMode="numeric" placeholder="301234567" onChange={(e) => setStir(e.target.value.replace(/\D/g, '').slice(0, 9))} /></F>
        <div>
          <p className="text-xs font-semibold text-muted">{t('region')}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {REGIONS.map((r) => <button key={r} type="button" aria-pressed={region === r} onClick={() => { haptic(); setRegion(r); }} className={CHIP(region === r)}>{L.region(r)}</button>)}
          </div>
          {show('region') ? <p className="mt-1 text-xs text-red-700">{show('region')}</p> : null}
        </div>
        <F label={t('address')}><input className={INPUT} value={address} maxLength={300} placeholder={t('addressPh')} onChange={(e) => setAddress(e.target.value)} /></F>

        {/* Bank rekvizitlari ixtiyoriy: minimal qadam uchun yashirin, hisob-faktura kerak bo'lganda ochiladi */}
        <button type="button" onClick={() => { haptic(); setBankOpen((v) => !v); }} aria-expanded={bankOpen} className="flex w-full items-center justify-between rounded-2xl border border-dashed border-line px-4 py-3 text-left">
          <span><span className="block text-sm font-semibold">{t('bank')}</span><span className="block text-xs text-muted">{t('bankHint')}</span></span>
          <CaretDownIcon size={18} className={`shrink-0 transition ${bankOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {bankOpen ? (
          <div className="space-y-4">
            <F label={t('director')}><input className={INPUT} value={director} maxLength={120} onChange={(e) => setDirector(e.target.value)} /></F>
            <F label={t('bankName')}><input className={INPUT} value={bankName} maxLength={160} onChange={(e) => setBankName(e.target.value)} /></F>
            <div className="grid grid-cols-[1fr_2fr] gap-2">
              <F label="MFO" err={show('mfo')}><input className={`${INPUT} font-mono`} value={mfo} inputMode="numeric" onChange={(e) => setMfo(e.target.value.replace(/\D/g, '').slice(0, 5))} /></F>
              <F label={t('account')} err={show('account')}><input className={`${INPUT} font-mono`} value={account} inputMode="numeric" onChange={(e) => setAccount(e.target.value.replace(/\D/g, '').slice(0, 20))} /></F>
            </div>
          </div>
        ) : null}

        {fail ? <Err>{fail}</Err> : null}
        <button type="button" disabled={busy} onClick={() => void submit()} className={BTN}>{busy ? t('saving') : t('submit')}</button>
        <p className="text-center text-xs text-muted">{t('after')}</p>
      </div>
    </main>
  );
}

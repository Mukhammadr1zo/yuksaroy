'use client';
/**
 * Mini App profili (egasi 2026-12-05): til tanlangandan keyin "Siz kimsiz?".
 *
 * Ikki profil: Mijoz (yuk jo'natadi yoki qabul qiladi, fuqaro ham) va Biznes (xizmat ko'rsatadi). Biznes
 * tanlansa xizmat turlari so'raladi (o'tkazib yuborsa ham bo'ladi). Tanlov profilda (PATCH /auth/me) saqlanadi:
 * boshqa qurilmada qayta so'ralmaydi. Turi keyin almashtirilmaydi (egasi: biznesdan mijozga o'tish mantiqsiz), biznes faqat xizmat turlarini o'zgartiradi. Bosh sahifa shunga moslanadi.
 */
import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRightIcon, BriefcaseIcon, CheckIcon, HourglassIcon, PackageIcon, SealCheckIcon, StampIcon, TrainIcon, TrayArrowDownIcon, TruckIcon, WarehouseIcon,
} from '@phosphor-icons/react';
import { BIZ_KINDS, type Audience, type BizKind } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { ApiError, api } from '@/lib/api';
import { openOut } from '@/lib/open-out';
import type { Me } from '@/lib/types-auth';
import { haptic, useTg } from './TgProvider';
import { CARD } from './bits';

const KIND_ICON: Record<BizKind, typeof TrainIcon> = { TERMINAL: WarehouseIcon, ASSET_OWNER: TrainIcon, FORWARDER: PackageIcon, DECLARANT: StampIcon, CARRIER: TruckIcon };

/** Profilni saqlaydi; tarmoq yiqilsa ham tanlov shu seansda ishlaydi (keyingi kirishda qayta so'raladi). */
export async function saveAudience(audience: Audience, bizKinds: BizKind[], me: Me | null, setMe: (m: Me) => void) {
  try {
    const m = await api<Me>('/auth/me', { method: 'PATCH', body: JSON.stringify({ audience, bizKinds }) });
    // Eski API (deploy paytida) maydonni qaytarmasa ham tanlov shu seansda ishlaydi: ekran qotib qolmasin
    setMe({ ...m, audience: m.audience ?? audience, bizKinds: m.bizKinds ?? bizKinds });
  } catch { if (me) setMe({ ...me, audience, bizKinds }); }
}

/** Birinchi kirishdagi tanlov: ikki katta karta, biznes bo'lsa xizmat turlari. */
export function AudienceGate({ me, setMe }: { me: Me | null; setMe: (m: Me) => void }) {
  const t = useTranslations('tg.audience');
  const [step, setStep] = useState<'who' | 'kinds'>('who');
  const [kinds, setKinds] = useState<BizKind[]>([]);
  const [busy, setBusy] = useState(false);
  const done = async (a: Audience, k: BizKind[]) => { setBusy(true); haptic('medium'); try { await saveAudience(a, k, me, setMe); } finally { setBusy(false); } };

  if (step === 'kinds') {
    return (
      <main id="main" className="mx-auto flex min-h-[var(--tg-vh,100dvh)] max-w-md flex-col px-5 pb-8 pt-10">
        <h1 className="font-display text-2xl font-bold leading-tight">{t('kindsTitle')}</h1>
        <p className="mt-2 text-sm text-muted">{t('kindsLead')}</p>
        <div className="mt-6 grid gap-2">
          {BIZ_KINDS.map((k) => {
            const on = kinds.includes(k); const Icon = KIND_ICON[k];
            return (
              <button key={k} type="button" role="checkbox" aria-checked={on} onClick={() => { haptic(); setKinds((x) => (on ? x.filter((y) => y !== k) : [...x, k])); }}
                className={`flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left transition active:scale-[0.99] ${on ? 'border-teal bg-teal-soft/60' : 'border-line bg-white'}`}>
                <Icon size={22} weight="duotone" className="shrink-0 text-teal-ink" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{t(`kind.${k}`)}</span><span className="block text-xs text-muted">{t(`kindHint.${k}`)}</span></span>
                <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${on ? 'bg-teal text-white' : 'border border-line'}`}>{on ? <CheckIcon size={14} weight="bold" aria-hidden="true" /> : null}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-auto grid gap-2 pt-6">
          <button type="button" disabled={busy || !kinds.length} onClick={() => void done('BUSINESS', kinds)} className="flex min-h-12 w-full items-center justify-center rounded-full bg-teal text-base font-semibold text-white active:scale-[0.98] disabled:bg-line disabled:text-muted">{t('continue')}</button>
          <button type="button" disabled={busy} onClick={() => void done('BUSINESS', [])} className="min-h-11 text-sm font-semibold text-muted">{t('skip')}</button>
        </div>
      </main>
    );
  }

  const Card = ({ icon, title, hint, items, onClick }: { icon: React.ReactNode; title: string; hint: string; items: string; onClick: () => void }) => (
    <button type="button" disabled={busy} onClick={onClick} className={`${CARD} flex w-full items-start gap-4 p-4 text-left transition active:scale-[0.99] active:bg-sand`}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-navy text-white">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-bold leading-tight">{title}</span>
        <span className="mt-0.5 block text-sm text-muted">{hint}</span>
        <span className="mt-2 block text-xs text-teal-ink">{items}</span>
      </span>
      <ArrowRightIcon size={20} className="mt-1 shrink-0 text-muted" aria-hidden="true" />
    </button>
  );
  return (
    <main id="main" className="mx-auto flex min-h-[var(--tg-vh,100dvh)] max-w-md flex-col px-5 pb-8 pt-10">
      <h1 className="font-display text-2xl font-bold leading-tight">{t('title')}</h1>
      <p className="mt-2 text-sm text-muted">{t('lead')}</p>
      <div className="mt-6 grid gap-3">
        <Card icon={<TrayArrowDownIcon size={26} weight="duotone" aria-hidden="true" />} title={t('client')} hint={t('clientHint')} items={t('clientItems')} onClick={() => void done('CLIENT', [])} />
        <Card icon={<BriefcaseIcon size={26} weight="duotone" aria-hidden="true" />} title={t('business')} hint={t('businessHint')} items={t('businessItems')} onClick={() => { haptic(); setStep('kinds'); }} />
      </div>
      <p className="mt-auto pt-6 text-center text-xs text-muted">{t('later')}</p>
    </main>
  );
}

/** Profil: biznes xizmat turlarini o'zgartirish (profil turi o'zgarmaydi). */
export function KindsEdit({ me, setMe }: { me: Me; setMe: (m: Me) => void }) {
  const t = useTranslations('tg.audience');
  const saved = (me.bizKinds ?? []) as BizKind[];
  const [kinds, setKinds] = useState<BizKind[]>(saved);
  const [busy, setBusy] = useState(false);
  const changed = kinds.length !== saved.length || kinds.some((k) => !saved.includes(k));
  return (
    <div className="mt-3">
      <p className="text-xs text-muted">{t('kindsTitle')}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {BIZ_KINDS.map((k) => {
          const on = kinds.includes(k);
          return (
            <button key={k} type="button" role="checkbox" aria-checked={on} onClick={() => { haptic(); setKinds((x) => (on ? x.filter((y) => y !== k) : [...x, k])); }}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold ${on ? 'bg-navy text-white' : 'border border-line bg-white'}`}>{t(`kind.${k}`)}</button>
          );
        })}
      </div>
      {changed ? (
        <button type="button" disabled={busy || !kinds.length} onClick={async () => { setBusy(true); haptic('medium'); try { await saveAudience('BUSINESS', kinds, me, setMe); } finally { setBusy(false); } }}
          className="mt-3 min-h-10 rounded-full bg-teal px-5 text-sm font-semibold text-white disabled:opacity-60">{t('save')}</button>
      ) : null}
    </div>
  );
}

/** Biznes ish joyi: bosh sahifa tepasida, tanlangan xizmat turlariga mos amallar. */
export type BizAction = { key: string; href: string; site?: boolean; Icon: typeof TrainIcon };
/**
 * Biznes amallari tanlangan xizmat turlariga mos (turlar tanlanmagan bo'lsa hammasi). Bosh sahifa qator qilib chizadi
 * (qayta dizayn 2026-12-07). linked: operator parki ulangan, unda "Kelgan so'rovlar" va "Vagonlarim" o'rniga
 * bosh sahifadagi park bloki va "Parkingizga mos so'rovlar" turadi (takror yo'q).
 */
export function bizActions(me: Me, linked: boolean): BizAction[] {
  const kinds = (me.bizKinds ?? []) as BizKind[];
  const all = !kinds.length;
  const has = (k: BizKind) => all || kinds.includes(k);
  const list: (BizAction & { show: boolean })[] = [
    { key: 'incoming', href: '/tg/rail', Icon: TrayArrowDownIcon, show: !linked && (has('ASSET_OWNER') || has('FORWARDER') || has('DECLARANT')) },
    { key: 'terminal', href: '/dashboard/terminals', site: true, Icon: WarehouseIcon, show: has('TERMINAL') },
    // "Mening vagonlarim" qatori yo'q: pastki menyuda "Vagonlarim" bor, ulanmagan bo'lsa profil qadamida "Ulash"
    { key: 'truck', href: '/tg/listings/new', Icon: TruckIcon, show: has('CARRIER') },
    { key: 'service', href: '/tg/service', Icon: StampIcon, show: has('FORWARDER') || has('DECLARANT') },
  ];
  return list.filter((a) => a.show);
}
/** Saytdagi kabinet sahifasi Telegram brauzerida ochiladi. */
export function useOpenSite() {
  const locale = useLocale();
  return (href: string) => (e: React.MouseEvent) => openOut(locale, href)(e);
}

type StepState = 'done' | 'wait' | 'todo';
type Step = { key: string; state: StepState; href?: string; site?: boolean; onClick?: () => void };
type OrgRow = { org: { stir: string | null; kycStatus: string; kycNote?: string | null } };

/**
 * Biznes profilini to'ldirish qadamlari (egasi 2026-12-05): vertikal timeline, har qadam holati bazadan.
 * Hammasi bajarilguncha bosh sahifa tepasida turadi, keyin "Profil to'liq" qatoriga qisqaradi.
 * Qadamlar: xizmat turlari, telefon, rekvizitlar (STIR), admin tasdig'i, keyin har tanlangan turga birinchi ish
 * (terminal, vagon parki, mashina e'loni, xizmat profili). So'rov yiqilsa qadam "bajarilmagan" ko'rinadi.
 */
export function BusinessSteps({ me, open = false, onComplete }: { me: Me; open?: boolean; onComplete?: (done: boolean) => void }) {
  const t = useTranslations('tg.audience.steps');
  const locale = useLocale();
  const { setMe } = useTg();
  const kinds = (me.bizKinds ?? []) as BizKind[];
  const [org, setOrg] = useState<OrgRow['org'] | null | undefined>(undefined);
  const [have, setHave] = useState<Partial<Record<BizKind, boolean | 'wait'>>>({});
  // To'liq bo'lmagan profil ixcham: faqat keyingi qadam; "Barcha qadamlar" bosilsa to'liq ro'yxat
  const [more, setMore] = useState(false);

  useEffect(() => {
    api<OrgRow[]>('/orgs/mine').then((r) => setOrg(r.find((m) => m.org.stir)?.org ?? r[0]?.org ?? null)).catch(() => setOrg(null));
    const ok = (k: BizKind, p: Promise<boolean | 'wait'>) => p.then((v) => setHave((h) => ({ ...h, [k]: v }))).catch(() => setHave((h) => ({ ...h, [k]: false })));
    if (kinds.includes('TERMINAL')) ok('TERMINAL', api<unknown[]>('/terminals/mine').then((r) => Array.isArray(r) && r.length > 0));
    if (kinds.includes('ASSET_OWNER')) ok('ASSET_OWNER', api('/fleet/me').then(() => true as const).catch((e) => (e instanceof ApiError && e.body?.code === 'FLEET_LINK' ? 'wait' as const : false)));
    if (kinds.includes('CARRIER')) ok('CARRIER', api<{ kind: string }[]>('/listings/mine').then((r) => r.some((l) => l.kind === 'TRUCK')));
    const svc = kinds.includes('FORWARDER') || kinds.includes('DECLARANT');
    // Tasdiqlangan profil = bajarildi, tekshiruvdagi = kutilmoqda
    if (svc) ok('FORWARDER', api<{ items: { status: string }[] }>('/services/profiles/mine').then((r) => r.items.some((i) => i.status === 'ACTIVE' || i.status === 'HIDDEN') ? true : r.items.some((i) => i.status === 'PENDING') ? 'wait' as const : false));
  }, [kinds.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  const kyc = org?.kycStatus;
  const steps: Step[] = [
    { key: 'kinds', state: kinds.length ? 'done' : 'todo', onClick: () => setMe({ ...me, audience: null }) },
    { key: 'phone', state: me.phone ? 'done' : 'todo', href: '/tg/profile' },
    // Rekvizitlar va admin tasdig'i bitta qadam: Mini App'dagi bitta ekranli forma saqlab, darhol tasdiqqa yuboradi
    { key: 'company', state: kyc === 'VERIFIED' ? 'done' : kyc === 'PENDING' ? 'wait' : 'todo', href: '/tg/company' },
    ...(kinds.includes('TERMINAL') ? [{ key: 'terminal', state: have.TERMINAL ? 'done' : 'todo', href: '/dashboard/terminals', site: true } as Step] : []),
    ...(kinds.includes('ASSET_OWNER') ? [{ key: 'fleet', state: have.ASSET_OWNER === true ? 'done' : have.ASSET_OWNER === 'wait' ? 'wait' : 'todo', href: '/tg/fleet' } as Step] : []),
    ...(kinds.includes('CARRIER') ? [{ key: 'truck', state: have.CARRIER ? 'done' : 'todo', href: '/tg/listings/new' } as Step] : []),
    ...(kinds.includes('FORWARDER') || kinds.includes('DECLARANT') ? [{ key: 'service', state: have.FORWARDER === true ? 'done' : have.FORWARDER === 'wait' ? 'wait' : 'todo', href: '/tg/service' } as Step] : []),
  ];
  // Har tur tekshiruvi kelmaguncha holat noma'lum: aks holda "Ulash" bir lahza chiqib, keyin yo'qolardi
  const checking = org === undefined
    || (kinds.includes('TERMINAL') && have.TERMINAL === undefined) || (kinds.includes('ASSET_OWNER') && have.ASSET_OWNER === undefined)
    || (kinds.includes('CARRIER') && have.CARRIER === undefined) || ((kinds.includes('FORWARDER') || kinds.includes('DECLARANT')) && have.FORWARDER === undefined);
  const doneN = steps.filter((s) => s.state === 'done').length;
  const all = !checking && doneN === steps.length;
  useEffect(() => { onComplete?.(all); }, [all]); // eslint-disable-line react-hooks/exhaustive-deps
  if (checking) return null; // jim: sahifa sakramasin, park bloki o'z skeletini ko'rsatadi
  // Birinchi bajarilmagan (kutilayotgan emas) qadam: tugma faqat shunda
  // Tekshiruvdagi qadamdan keyingilari unga bog'liq (masalan, park kompaniya tasdiqlangach ulanadi): unda tugma yo'q
  const firstOpen = steps.find((s) => s.state !== 'done');
  const current = firstOpen?.state === 'todo' ? firstOpen.key : undefined;

  if (all && !open) return null; // to'liq profil: sarlavhada galochka (ProfileCheck)

  /*
   * Ixcham holatlar (dizayn 2026-12-07):
   *  - bajarilmagan qadam bor: progress va faqat keyingi qadam, bitta asosiy tugma;
   *  - faqat tekshiruvdagilar qoldi: ingichka ma'lumot qatori, tugmasiz (foydalanuvchi hech narsa qilmaydi).
   */
  const next = firstOpen?.state === 'todo' ? firstOpen : undefined;
  const waiting = steps.filter((s) => s.state === 'wait');
  const after = steps.filter((s) => s.state === 'todo');
  const pct = Math.round((doneN / steps.length) * 100);
  if (!all && !more) {
    if (!next) {
      return (
        <button type="button" onClick={() => { haptic(); setMore(true); }} aria-expanded={false}
          className="flex w-full items-center gap-3 rounded-card border border-amber/40 bg-amber-soft px-4 py-3 text-left active:opacity-90">
          <HourglassIcon size={20} weight="duotone" className="shrink-0 text-amber-ink" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-amber-ink">{t('waitTitle', { what: waiting.map((s) => t(`${s.key}.title`)).join(', ') })}</span>
            <span className="block text-xs text-amber-ink/80">{t('waitHint')}{after.length ? `. ${t('thenNext', { what: t(`${after[0]!.key}.title`) })}` : ''}</span>
          </span>
          <span className="shrink-0 font-mono text-xs tabular-nums text-amber-ink/80">{doneN}/{steps.length}</span>
        </button>
      );
    }
    const cta = t(`${next.key}.cta`);
    const go = next.onClick
      ? <button type="button" onClick={() => { haptic(); next.onClick!(); }} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-teal px-4 text-sm font-semibold text-white active:scale-[0.98]">{cta}<ArrowRightIcon size={16} weight="bold" aria-hidden="true" /></button>
      : <Link href={next.href!} onClick={(e) => { haptic(); if (next.site) openOut(locale, next.href!)(e); }} className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-teal px-4 text-sm font-semibold text-white active:scale-[0.98]">{cta}<ArrowRightIcon size={16} weight="bold" aria-hidden="true" /></Link>;
    return (
      <section aria-labelledby="steps-h" className={`${CARD} p-4`}>
        <div className="flex items-center gap-3">
          {/* Progress halqasi: necha qadam bajarilgani bir qarashda */}
          <span className="relative h-11 w-11 shrink-0" aria-hidden="true">
            <svg viewBox="0 0 44 44" className="h-11 w-11 -rotate-90"><circle cx="22" cy="22" r="19" fill="none" strokeWidth="4" className="stroke-sand" /><circle cx="22" cy="22" r="19" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-teal" strokeDasharray={`${(pct / 100) * 119.4} 119.4`} /></svg>
            <span className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-bold tabular-nums">{doneN}/{steps.length}</span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-muted">{t('next')}</span>
            <span id="steps-h" className="block text-[15px] font-bold leading-snug">{t(`${next.key}.title`)}</span>
            <span className="block text-xs text-muted">{next.key === 'company' && kyc === 'REJECTED' ? `${t('rejected')}${org?.kycNote ? `: ${org.kycNote}` : ''}` : t(`${next.key}.hint`)}</span>
          </span>
        </div>
        <div className="mt-3">{go}</div>
        <button type="button" onClick={() => { haptic(); setMore(true); }} aria-expanded={false} className="mt-1 inline-flex min-h-11 w-full items-center justify-center text-xs font-semibold text-teal-ink">
          {t('showAll', { n: steps.length })}
        </button>
      </section>
    );
  }
  return (
    <section className={`${CARD} p-4`}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold">{t('title')}</h2>
        {!all ? <button type="button" onClick={() => { haptic(); setMore(false); }} aria-expanded className="-my-2 -mr-2 inline-flex min-h-11 items-center px-2 text-xs font-semibold text-teal-ink">{t('hide')}</button>
          : <span className="font-mono text-xs tabular-nums text-muted">{doneN}/{steps.length}</span>}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sand" aria-hidden="true">
        <div className="h-full rounded-full bg-teal transition-all" style={{ width: `${Math.round((doneN / steps.length) * 100)}%` }} />
      </div>
      <ol className="mt-4">
        {steps.map((s, i) => {
          const last = i === steps.length - 1;
          const cur = s.key === current;
          return (
            <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0">
              {!last ? <span className={`absolute left-[11px] top-6 h-[calc(100%-16px)] w-0.5 ${s.state === 'done' ? 'bg-teal' : 'bg-line'}`} aria-hidden="true" /> : null}
              <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${s.state === 'done' ? 'bg-teal text-white' : s.state === 'wait' ? 'bg-amber text-ink' : cur ? 'border-2 border-teal bg-white text-teal-ink' : 'border border-line bg-white text-muted'}`}>
                {s.state === 'done' ? <CheckIcon size={13} weight="bold" aria-hidden="true" /> : s.state === 'wait' ? <HourglassIcon size={13} weight="bold" aria-hidden="true" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-semibold leading-tight ${s.state === 'done' ? 'text-muted line-through decoration-teal/40' : ''}`}>{t(`${s.key}.title`)}</p>
                <p className="mt-0.5 text-xs text-muted">{s.state === 'wait' ? t('waitHint') : s.key === 'company' && kyc === 'REJECTED' ? `${t('rejected')}${org?.kycNote ? `: ${org.kycNote}` : ''}` : t(`${s.key}.hint`)}</p>
                {cur ? (
                  s.onClick
                    ? <button type="button" onClick={() => { haptic(); s.onClick!(); }} className="mt-2 inline-flex min-h-10 items-center gap-1 rounded-full bg-teal px-4 text-xs font-semibold text-white active:scale-[0.97]">{t(`${s.key}.cta`)}<ArrowRightIcon size={14} aria-hidden="true" /></button>
                    : <Link href={s.href!} onClick={(e) => { haptic(); if (s.site) openOut(locale, s.href!)(e); }} className="mt-2 inline-flex min-h-10 items-center gap-1 rounded-full bg-teal px-4 text-xs font-semibold text-white active:scale-[0.97]">{t(`${s.key}.cta`)}<ArrowRightIcon size={14} aria-hidden="true" /></Link>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** Profil to'liq: salomlashish yonida faqat galochka; bosilsa qadamlar ochiladi/yopiladi (egasi 2026-12-07). */
export function ProfileCheck({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const t = useTranslations('tg.audience.steps');
  return (
    <button type="button" onClick={() => { haptic(); onToggle(); }} aria-expanded={open} aria-label={t('complete')} title={t('complete')}
      className="-m-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-teal active:bg-teal-soft">
      <SealCheckIcon size={20} weight="fill" aria-hidden="true" />
    </button>
  );
}

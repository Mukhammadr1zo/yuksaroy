'use client';
/**
 * Mini App profili (egasi 2026-12-05): til tanlangandan keyin "Siz kimsiz?".
 *
 * Ikki profil: Mijoz (yuk jo'natadi yoki qabul qiladi, fuqaro ham) va Biznes (xizmat ko'rsatadi). Biznes
 * tanlansa xizmat turlari so'raladi (o'tkazib yuborsa ham bo'ladi). Tanlov profilda (PATCH /auth/me) saqlanadi:
 * boshqa qurilmada qayta so'ralmaydi va Profil bo'limida almashtiriladi. Bosh sahifa shunga moslanadi.
 */
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRightIcon, BriefcaseIcon, CheckIcon, PackageIcon, SealCheckIcon, StampIcon, TrainIcon, TrayArrowDownIcon, TruckIcon, WarehouseIcon,
} from '@phosphor-icons/react';
import { BIZ_KINDS, type Audience, type BizKind } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/api';
import { openOut } from '@/lib/open-out';
import type { Me } from '@/lib/types-auth';
import { haptic } from './TgProvider';
import { CARD } from './bits';

const KIND_ICON: Record<BizKind, typeof TrainIcon> = { TERMINAL: WarehouseIcon, ASSET_OWNER: TrainIcon, FORWARDER: PackageIcon, DECLARANT: StampIcon, CARRIER: TruckIcon };

/** Profilni saqlaydi; tarmoq yiqilsa ham tanlov shu seansda ishlaydi (keyingi kirishda qayta so'raladi). */
export async function saveAudience(audience: Audience, bizKinds: BizKind[], me: Me | null, setMe: (m: Me) => void) {
  try { setMe(await api<Me>('/auth/me', { method: 'PATCH', body: JSON.stringify({ audience, bizKinds }) })); }
  catch { if (me) setMe({ ...me, audience, bizKinds }); }
}

/** Birinchi kirishdagi tanlov: ikki katta karta, biznes bo'lsa xizmat turlari. */
export function AudienceGate({ me, setMe }: { me: Me | null; setMe: (m: Me) => void }) {
  const t = useTranslations('tg.audience');
  const [step, setStep] = useState<'who' | 'kinds'>('who');
  const [kinds, setKinds] = useState<BizKind[]>([]);
  const [busy, setBusy] = useState(false);
  const done = async (a: Audience, k: BizKind[]) => { setBusy(true); haptic('medium'); await saveAudience(a, k, me, setMe); };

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

/** Biznes ish joyi: bosh sahifa tepasida, tanlangan xizmat turlariga mos amallar. */
export function BusinessPanel({ me }: { me: Me }) {
  const t = useTranslations('tg.audience');
  const locale = useLocale();
  const kinds = (me.bizKinds ?? []) as BizKind[];
  const all = !kinds.length; // turlar tanlanmagan: hammasi ko'rsatiladi
  const has = (k: BizKind) => all || kinds.includes(k);
  // Ichki sahifa (Link) yoki saytdagi kabinet (Telegram brauzerida)
  const actions: { key: string; href: string; site?: boolean; Icon: typeof TrainIcon; show: boolean }[] = [
    { key: 'incoming', href: '/tg/rail', Icon: TrayArrowDownIcon, show: has('ASSET_OWNER') || has('FORWARDER') || has('DECLARANT') },
    { key: 'terminal', href: '/dashboard/terminals', site: true, Icon: WarehouseIcon, show: has('TERMINAL') },
    { key: 'fleet', href: '/tg/fleet', Icon: TrainIcon, show: has('ASSET_OWNER') },
    { key: 'truck', href: '/tg/listings/new', Icon: TruckIcon, show: has('CARRIER') },
    { key: 'service', href: '/dashboard/market?tab=profile', site: true, Icon: StampIcon, show: has('FORWARDER') || has('DECLARANT') },
  ];
  return (
    <section className="mt-4">
      <div className="grid grid-cols-2 gap-2">
        {actions.filter((a) => a.show).map((a) => (
          <Link key={a.key} href={a.href} onClick={(e) => { haptic(); if (a.site) openOut(locale, a.href)(e); }}
            className={`${CARD} flex min-h-[96px] flex-col justify-between p-3 transition active:scale-[0.97] active:bg-sand`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-soft text-teal-ink"><a.Icon size={20} weight="duotone" aria-hidden="true" /></span>
            <span><span className="block text-[13px] font-semibold leading-tight">{t(`act.${a.key}`)}</span><span className="mt-0.5 block text-[11px] leading-tight text-muted">{t(`actHint.${a.key}`)}</span></span>
          </Link>
        ))}
      </div>
      {/* Tasdiq belgisi: rekvizitlar to'liq va admin tekshirgach mijozlar ishonchi oshadi */}
      <Link href="/dashboard/organization" onClick={(e) => { haptic(); openOut(locale, '/dashboard/organization')(e); }}
        className="mt-2 flex items-center gap-3 rounded-card bg-navy p-4 text-white active:opacity-90">
        <SealCheckIcon size={26} weight="duotone" className="shrink-0 text-teal-lit" aria-hidden="true" />
        <span className="min-w-0"><span className="block font-bold">{t('verify')}</span><span className="block text-xs text-white/80">{t('verifyHint')}</span></span>
        <ArrowRightIcon size={18} className="ml-auto shrink-0" aria-hidden="true" />
      </Link>
    </section>
  );
}

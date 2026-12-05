'use client';
// /tg/fleet: «Mening vagonlarim» (vagon operatori). Butun mantiq FleetView ichida, sayt kabineti bilan bir xil.
import { useTranslations } from 'next-intl';
import { FleetView } from '@/components/fleet/FleetView';
import { ArrowRightIcon } from '@phosphor-icons/react';
import { Link } from '@/i18n/navigation';
import { CARD } from '@/components/tg/bits';

export default function TgFleetPage() {
  const t = useTranslations('fleet');
  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <h1 className="font-display text-xl font-bold">{t('title')}</h1>
      <p className="mt-1 text-sm text-muted">{t('lead')}</p>
      {/* Vagon tabi operatorda shu sahifa: begona vagonni qidirish shu yerdan */}
      <Link href="/tg/wagon" className="mt-2 inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-teal-ink">{t('searchOther')} <ArrowRightIcon size={14} aria-hidden="true" /></Link>
      {/* Tashkilot ro'yxati saytda: Mini App ichida sayt sahifasi Telegram brauzerida ochiladi */}
      <div className="mt-4"><FleetView orgHref="/dashboard/organization" card={CARD} external /></div>
    </main>
  );
}

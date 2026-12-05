'use client';
// Kabinet: «Mening vagonlarim» (vagon operatori). Mini App dagi /tg/fleet bilan bir xil komponent.
// Sahifa keng (egasi 2026-12-05: Oqim saytda d-railway kabi keng); boshqa bo'limlar FleetView ichida avvalgi enida.
import { useTranslations } from 'next-intl';
import { FleetView } from '@/components/fleet/FleetView';

export default function DashboardFleetPage() {
  const t = useTranslations('fleet');
  return (
    <div className="max-w-6xl">
      <h1 className="font-display text-3xl font-bold">{t('title')}</h1>
      <p className="mt-1 max-w-2xl text-muted">{t('lead')}</p>
      <div className="mt-6"><FleetView orgHref="/dashboard/organization" card="rounded-card border border-line bg-white" /></div>
    </div>
  );
}

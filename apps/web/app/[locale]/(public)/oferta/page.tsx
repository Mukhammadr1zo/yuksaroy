import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { LegalPage, legalDoc } from '@/components/site/LegalPage';
import { alt } from '@/lib/seo';

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const m = legalDoc(locale).offer.meta;
  return { title: m.title, description: m.description, ...alt(locale, '/oferta') };
}

/** Ommaviy oferta (egasi 2026-12-05): yuridik asosiy hujjat, rozilik shu versiyaga olinadi (Consent jadvali). */
export default async function OfferPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <LegalPage locale={locale} doc="offer" />;
}

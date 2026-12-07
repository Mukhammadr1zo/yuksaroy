import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyWagonsBoard } from '@/components/fleet/EmptyWagonsBoard';
import { alt } from '@/lib/seo';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'emptyWagons' });
  return { title: `${t('title')} · YukSaroy`, description: t('metaDesc'), ...alt(locale, '/empty-wagons') };
}

/** Bo'sh vagon e'lonlari (2026-12-07): operatorlar beradi, yuk egalari ko'radi va bog'lanadi. Ro'yxat brauzerda yuklanadi (yangi e'lon darhol ko'rinsin). */
export default async function EmptyWagonsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('emptyWagons');
  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="mx-auto max-w-6xl px-6 py-10 md:py-14">
          <h1 className="font-display text-3xl font-bold leading-[1.08] text-navy md:text-5xl">{t('title')}</h1>
          <p className="mt-3 max-w-[62ch] text-lg text-muted">{t('lead')}</p>
        </div>
      </section>
      <section className="bg-sand">
        <div className="mx-auto max-w-6xl px-6 py-8 md:py-10"><EmptyWagonsBoard /></div>
      </section>
    </>
  );
}

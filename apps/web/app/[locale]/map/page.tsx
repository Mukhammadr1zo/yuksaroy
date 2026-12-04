import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Header } from '@/components/site/Header';
import { MapView } from '@/components/map/MapView';
import { parseState } from '@/components/map/state';
import { TerminalCard } from '@/components/catalog/TerminalCard';
import { ListingCard } from '@/components/catalog/ListingCard';
import { Impressions } from '@/components/catalog/Impressions';
import { sapi, uapi } from '@/lib/server-api';
import type { Page, TerminalCard as T } from '@/lib/types';
import type { ListingPage } from '@/lib/types-listing';
import { alt } from '@/lib/seo';

// Keshsiz: terminal kartalari odamga qarab farq qiladi (obunasizga terminal nuqtalari ham yo'q, 2026-11-29)
export const dynamic = 'force-dynamic';
type Params = { params: Promise<{ locale: string }> };
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v.filter(Boolean).at(-1) : v) ?? '';

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'map.meta' });
  return { title: t('title'), description: t('description'), ...alt(locale, '/map') };
}

/**
 * /map: Header ostida to'liq balandlikdagi xarita, Footer yo'q (shuning uchun (public) guruhidan tashqarida).
 * Kartalar server'da tayyorlanadi (TerminalCard, ListingCard), MapView ularni ko'rinish va filtr bo'yicha tanlab ko'rsatadi.
 * Xarita nuqtalari mijozda /v1/map-objects.geojson dan olinadi.
 */
export default async function MapPage({ params, searchParams }: Params & { searchParams: Promise<SP> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const initial = parseState((k) => one(sp[k]));
  // ponytail: 50 tadan ortiq obyektga karta tayyorlanmaydi, MapView qisqa qator ko'rsatadi; ko'payganda sahifalab olinadi
  const [terms, lists] = await Promise.all([
    uapi<Page<T>>('/terminals?limit=50').catch(() => null),
    sapi<ListingPage>('/listings?limit=50', 60).catch(() => null),
  ]);
  const cards: Record<string, ReactNode> = {};
  // Mayoq karta bilan birga o'rnatiladi: MapView faqat ko'rinishdagi kartalarni chizadi, ro'yxatni esa bo'lib
  // (oxiriga surilganda) chizadi, shuning uchun sanoq aniq: ro'yxatda hali chizilmagan karta sanalmaydi.
  // Koordinatasiz terminal xaritada o'z nuqtasi bilan turmaydi (reestr shahobchasi stansiya guruhida), ya'ni
  // kartasi hech qachon chizilmaydi: birinchi 50 tadan ko'pi shunday edi va faqat sahifa yukini oshirardi
  for (const x of terms?.items ?? []) if (!x.locked && x.lat != null && x.lng != null) cards[`terminal:${x.id}`] = <><TerminalCard t={x} /><Impressions kind="terminal" ids={[x.id]} surface="map" /></>;
  for (const l of lists?.items ?? []) cards[`${l.kind === 'TRUCK' ? 'truck' : 'equipment'}:${l.id}`] = <><ListingCard l={l} /><Impressions kind="listing" ids={[l.id]} surface="map" /></>;

  return (
    <div className="flex h-dvh flex-col">
      <Header />
      {/* main shu yerda, MapView ichida emas: MapView bosh sahifada va do'kon sahifasida ham
          chiziladi, u yerda esa qobiqning o'z main i bor va ikkita main bir-birining ichiga
          tushib qolardi. Sakrash havolasining nishoni har sahifada bitta bo'lishi kerak. */}
      <main id="main" className="flex min-h-0 flex-1 flex-col">
        <MapView initial={initial} cards={cards} />
      </main>
    </div>
  );
}

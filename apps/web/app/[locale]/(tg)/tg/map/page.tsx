import type { ReactNode } from 'react';
import { getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import type { SearchLang } from '@yuksaroy/domain';
import { parseState } from '@/components/map/state';
import { ListingRow } from '@/components/tg/bits';
import { TgMap } from '@/components/tg/TgMap';
import { sapi } from '@/lib/server-api';
import type { ListingPage } from '@/lib/types-listing';

// /tg/map: to'liq balandlikdagi interaktiv xarita, ro'yxat pastki panelda (MapView'ning mobil paneli). Kartalar Mini App qatorlari (/tg havolalari).
// 2026-11-29: terminallar faqat terminal obunachisiga, shuning uchun ularning kartalari serverda emas, TgMap da (/paid/terminals).
type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v.filter(Boolean).at(-1) : v) ?? '';

export default async function TgMapPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<SP> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const lang = (await getLocale()) as SearchLang;
  const t = await getTranslations('tg.map');
  const sp = await searchParams;
  const initial = parseState((k) => one(sp[k]));
  const lists = await sapi<ListingPage>('/listings?limit=50', 60).catch(() => null);
  const cards: Record<string, ReactNode> = {};
  for (const l of lists?.items ?? []) cards[`${l.kind === 'TRUCK' ? 'truck' : 'equipment'}:${l.id}`] = <ListingRow key={l.id} l={l} lang={lang} />;
  // Balandlik: ekran minus tab paneli. Panel yashirin bo'lsa ildiz pastki xavfsiz hudud bilan to'ldiriladi (tg.css), shuning uchun
  // ikkisining kattasi ayiriladi: aks holda sahifa xavfsiz hudud qadar surilib qoladi
  return (
    <main id="main" className="flex flex-col" style={{ height: 'calc(var(--tg-vh, 100dvh) - max(var(--tg-tabbar-space, 0px), env(safe-area-inset-bottom, 0px)))' }}>
      <h1 className="sr-only">{t('title')}</h1>
      <TgMap initial={initial} cards={cards} lang={lang} />
    </main>
  );
}

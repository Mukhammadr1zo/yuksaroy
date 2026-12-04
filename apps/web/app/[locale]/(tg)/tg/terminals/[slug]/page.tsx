// /tg/terminals/[slug]: ixcham tafsilot: nom, tur, viloyat, baho, tariflar ustuni, bugungi slotlar tasmasi, telefon (kirganlarga), bron va xarita tugmalari. MainButton = bron.
// Reestr shahobchasi (egasi tasdiqlamagan): tarif va bron yo'q, shuning uchun sahifa tupik bo'lmasin: telefon, platformaga yozish, xarita, shu stansiyadagi boshqalar, pasport va da'vo.
// 2026-11-29: karta faqat terminal obunachisiga, shuning uchun mazmun mijoz tomonida /paid/terminals/:slug dan (TerminalDetailView).
import { setRequestLocale } from 'next-intl/server';
import type { SearchLang } from '@yuksaroy/domain';
import { TerminalDetailView } from '@/components/tg/TerminalDetailView';

type Params = { params: Promise<{ locale: string; slug: string }> };

export default async function TgTerminalPage({ params }: Params) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  return <TerminalDetailView slug={slug} lang={locale as SearchLang} />;
}

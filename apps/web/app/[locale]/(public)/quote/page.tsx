import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { QuickQuote } from '@/components/catalog/QuickQuote';
import { isLocked, uapi, uapiOrLocked } from '@/lib/server-api';
import type { TerminalDetail } from '@/lib/types';
import { alt } from '@/lib/seo';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'meta.quote' });
  return { title: t('title'), description: t('description'), ...alt(locale, '/quote') };
}

export default async function QuotePage({ searchParams }: { searchParams: Promise<{ terminal?: string }> }) {
  const { terminal } = await searchParams;
  const t = await getTranslations('quote');
  // Slug bo'yicha to'g'ridan-to'g'ri: ilgari ro'yxatning birinchi 50 tasidan qidirilib, qolganlari topilmasdi.
  // Eski havolalar id bilan keladi (booking va terminal sahifasi), shuning uchun slug topilmasa
  // eski yo'l qoladi; ular slug berishga o'tgach u olib tashlanadi.
  // cuid (id) slug emas: u bilan ortiqcha so'rov yuborilmaydi
  const isId = !!terminal && /^c[a-z0-9]{24}$/.test(terminal);
  // Obunasizga terminal yopiq (2026-11-29): qulflangan bo'lsa hisob stansiya bo'yicha qoladi, nomsiz takliflar bilan
  const bySlug = terminal && !isId ? await uapiOrLocked<TerminalDetail>(`/terminals/${encodeURIComponent(terminal)}`) : null;
  const tt = terminal
    ? (bySlug && !isLocked(bySlug) ? bySlug : null)
      ?? (await uapi<{ items: TerminalDetail[] }>('/terminals?limit=50').catch(() => null))?.items.find((x) => x.id === terminal) ?? null
    : null;
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="font-display text-3xl font-bold">{t('heading')}</h1>
      <p className="mt-2 text-muted">{t('lead.prefix')} <span className="font-mono">{t('lead.formula')}</span>{t('lead.suffix')}</p>
      <div className="mt-6 rounded-card border border-line bg-white p-5">
        <QuickQuote terminalId={tt?.id} terminalName={tt?.name} terminalDemo={tt?.isDemo} />
      </div>
      <p className="mt-4 text-xs text-muted">{t('disclaimer')}</p>
    </div>
  );
}

'use client';
/**
 * Temir yo'l yuki (egasi so'rovi 2026-11-29, 1-bosqich): mijoz yo'nalishni tanlaydi (import, eksport,
 * ichki) va bitta so'rov yozadi. So'rov faqat admin tasdiqlagan vagon egasi, ekspeditor va deklarantlarga
 * boradi (market.service recipients RAIL). Bu sahifada: yo'nalish tugmalari, mening so'rovlarim va,
 * tasdiqlangan ijrochiga, unga mos ochiq so'rovlar.
 */
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { RAIL_NEED_KIND, type RailNeed } from '@yuksaroy/domain';
import { api } from '@/lib/api';
import type { MarketRequest, Paged } from '@/lib/types-market';
import { useTg } from '@/components/tg/TgProvider';
import { Empty, Skeleton } from '@/components/tg/bits';
import { RailDirections, RailRow } from '@/components/tg/rail';

export default function TgRailHome() {
  const t = useTranslations('tg.rail');
  const { me } = useTg();
  const [mine, setMine] = useState<MarketRequest[] | null>(null);
  const [incoming, setIncoming] = useState<MarketRequest[] | null>(null);

  useEffect(() => {
    api<Paged<MarketRequest>>('/market/requests/mine?limit=50')
      .then((r) => setMine(r.items.filter((x) => x.board === 'RAIL')))
      .catch(() => setMine([]));
    // Ijrochi emas (tasdiqlangan tashkiloti yo'q) bo'lsa bo'lim umuman chiqmaydi
    api<{ kinds: string[] }>('/market/rail/me')
      .then(async ({ kinds }) => {
        if (!kinds.length) return;
        const r = await api<Paged<MarketRequest>>('/market/requests?board=RAIL&limit=50');
        setIncoming(r.items.filter((x) => x.createdById !== me?.id && (x.needs ?? []).some((n) => kinds.includes(RAIL_NEED_KIND[n as RailNeed]))));
      })
      .catch(() => {});
  }, [me?.id]);

  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <h1 className="font-display text-xl font-bold">{t('title')}</h1>
      <p className="mt-0.5 text-sm text-muted">{t('lead')}</p>

      <h2 className="mb-2 mt-4 text-sm font-bold">{t('ask')}</h2>
      <RailDirections />

      {incoming ? (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-bold">{t('incoming')}</h2>
          {incoming.length ? <ul className="space-y-2">{incoming.map((r) => <li key={r.id}><RailRow r={r} /></li>)}</ul> : <Empty>{t('incomingEmpty')}</Empty>}
        </section>
      ) : null}

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-bold">{t('mine')}</h2>
        {mine === null ? <Skeleton n={2} h="h-16" />
          : mine.length ? <ul className="space-y-2">{mine.map((r) => <li key={r.id}><RailRow r={r} /></li>)}</ul>
            : <Empty>{t('mineEmpty')}</Empty>}
      </section>
    </main>
  );
}

'use client';
// Temir yo'l so'rovi (RAIL) uchun Mini App bo'laklari: yo'nalish tugmalari va so'rov qatori.
import { useTranslations } from 'next-intl';
import { ArrowRightIcon, ArrowSquareInIcon, ArrowSquareOutIcon, TrainIcon } from '@phosphor-icons/react';
import { RAIL_DIRECTIONS, type RailDirection } from '@yuksaroy/domain';
import { Link } from '@/i18n/navigation';
import type { MarketRequest } from '@/lib/types-market';
import { MarketStatusPill } from '@/components/market/bits';
import { haptic } from './TgProvider';
import { CARD } from './bits';

// Temir yo'l yuki: samolyot emas (egasi 2026-11-29). Import ichkariga, eksport tashqariga, ichki poyezd
const DIR_ICON = { IMPORT: ArrowSquareInIcon, EXPORT: ArrowSquareOutIcon, LOCAL: TrainIcon } as const;

/** Uch yo'nalish: mijoz avval yukining qayerga ketishini tanlaydi, forma shunga moslanadi. */
export function RailDirections() {
  const t = useTranslations('tg.rail');
  return (
    <div className="grid gap-2">
      {RAIL_DIRECTIONS.map((d) => {
        const Icon = DIR_ICON[d];
        return (
          <Link key={d} href={`/tg/rail/new?dir=${d}`} onClick={() => haptic()} className={`${CARD} flex items-center gap-3 p-3 active:bg-sand`}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-soft text-teal-ink"><Icon size={20} weight="duotone" aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight">{t(`dir.${d}`)}</span>
              <span className="block text-xs leading-tight text-muted">{t(`dirHint.${d}`)}</span>
            </span>
            <ArrowRightIcon size={18} className="ml-auto shrink-0 text-muted" aria-hidden="true" />
          </Link>
        );
      })}
    </div>
  );
}

/** Bosh sahifa uchun ixcham variant: uch ustunli plitka, bir qarashda tanlanadi (2026-12-05 qayta dizayn). */
export function RailTiles() {
  const t = useTranslations('tg.rail');
  return (
    <div className="grid grid-cols-3 gap-2">
      {RAIL_DIRECTIONS.map((d) => {
        const Icon = DIR_ICON[d];
        return (
          <Link key={d} href={`/tg/rail/new?dir=${d}`} onClick={() => haptic()} aria-label={t(`dir.${d}`)}
            className={`${CARD} flex min-h-[108px] flex-col justify-between p-3 transition active:scale-[0.97] active:bg-sand`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-soft text-teal-ink"><Icon size={20} weight="duotone" aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block text-sm font-bold leading-tight">{t(`dirShort.${d}`)}</span>
              <span className="mt-0.5 block text-[11px] leading-tight text-muted">{t(`dirTile.${d}`)}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** Ro'yxat qatori: yo'l, yuk va vagon soni, holat va takliflar soni. */
export function RailRow({ r }: { r: MarketRequest }) {
  const t = useTranslations('tg.rail');
  const dir = r.direction as RailDirection | null | undefined;
  return (
    <Link href={`/tg/rail/${r.no}`} onClick={() => haptic()} className={`${CARD} block p-3 active:bg-sand`}>
      <div className="flex items-center gap-2">
        <span className="font-mono text-sm font-bold">{r.no}</span>
        {dir ? <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold">{t(`dirShort.${dir}`)}</span> : null}
        <MarketStatusPill status={r.status} />
        <span className="ml-auto text-xs text-muted">{t('offersCount', { count: r.offersCount })}</span>
      </div>
      <p className="mt-1 truncate text-sm font-semibold">{r.fromText} → {r.toText}</p>
      <p className="truncate text-xs text-muted">{[r.cargoName, r.wagonsCount ? t('wagonsN', { n: r.wagonsCount }) : ''].filter(Boolean).join(' · ')}</p>
    </Link>
  );
}

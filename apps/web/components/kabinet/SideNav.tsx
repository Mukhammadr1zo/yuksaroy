'use client';
// Ish maydonining chap menyusi: o'n ikkita yassi banddan olti bandga tushdi.
// Har band bitta savolga javob beradi (nima kutilyapti, nimam bor, ish qaysi bosqichda, hujjat, tashkilot).
// Keng ekranda yig'iladi (KabinetShell): yig'ilganda faqat belgi, nomi izohda.
import { useEffect, useState, type ComponentType } from 'react';
import { useTranslations } from 'next-intl';
import {
  BuildingsIcon, CaretDoubleLeftIcon, CaretDoubleRightIcon, ChatCircleIcon, ClipboardTextIcon, CreditCardIcon, FileTextIcon,
  IdentificationCardIcon, LightningIcon, StorefrontIcon, TrainSimpleIcon, type IconProps,
} from '@phosphor-icons/react';
import { Link, usePathname } from '@/i18n/navigation';
import { api, hasSession } from '@/lib/api';

const LINKS: { href: string; key: string; exact?: boolean; Icon: ComponentType<IconProps> }[] = [
  { href: '/dashboard', key: 'now', exact: true, Icon: LightningIcon },
  { href: '/dashboard/objects', key: 'objects', Icon: BuildingsIcon },
  { href: '/dashboard/fleet', key: 'fleet', Icon: TrainSimpleIcon },
  { href: '/dashboard/orders', key: 'orders', Icon: ClipboardTextIcon },
  { href: '/dashboard/inquiries', key: 'chats', Icon: ChatCircleIcon },
  { href: '/dashboard/market', key: 'market', Icon: StorefrontIcon },
  { href: '/dashboard/subscription', key: 'subscription', Icon: CreditCardIcon },
  { href: '/dashboard/documents', key: 'documents', Icon: FileTextIcon },
  { href: '/dashboard/organization', key: 'org', Icon: IdentificationCardIcon },
];

export function SideNav({ counts, collapsed, onToggle }: { counts?: Partial<Record<string, number>>; collapsed?: boolean; onToggle?: () => void }) {
  const t = useTranslations('kabinet.side');
  const path = usePathname();
  // O'qilmagan xabar menyuda ko'rinadi: aks holda javob kelgani faqat yozishmani
  // ochgandan keyin bilinardi. Sahifa almashganda qayta so'raladi, shu bilan yangilanadi.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!hasSession()) return;
    api<{ count: number }>('/inquiries/unread').then((r) => setUnread(r.count)).catch(() => {});
  }, [path]);
  return (
    <nav aria-label={t('aria')} className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0">
      {onToggle ? (
        <button type="button" onClick={onToggle} aria-expanded={!collapsed} title={t(collapsed ? 'expand' : 'collapse')} aria-label={t(collapsed ? 'expand' : 'collapse')}
          className={`mb-1 hidden min-h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-muted transition-colors hover:bg-white hover:text-navy lg:flex ${collapsed ? 'justify-center px-0' : ''}`}>
          {collapsed ? <CaretDoubleRightIcon size={18} aria-hidden="true" /> : <><CaretDoubleLeftIcon size={16} aria-hidden="true" />{t('collapse')}</>}
        </button>
      ) : null}
      {LINKS.map(({ href, key, exact, Icon }) => {
        const on = exact ? path === href : path === href || path.startsWith(`${href}/`);
        const n = key === 'chats' ? (counts?.[key] ?? unread) : counts?.[key];
        return (
          <Link key={href} href={href} title={collapsed ? t(key) : undefined} aria-label={collapsed ? t(key) : undefined}
            className={`relative flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition-colors duration-150 lg:shrink ${collapsed ? 'lg:justify-center lg:px-0' : ''} ${on ? 'bg-navy text-white' : 'text-muted hover:bg-white hover:text-navy'}`}>
            <Icon size={18} weight={on ? 'fill' : 'regular'} aria-hidden="true" className={`shrink-0 ${collapsed ? '' : 'hidden lg:block'}`} />
            <span className={collapsed ? 'lg:sr-only' : ''}>{t(key)}</span>
            {/* Amber fonda matn ink: oq raqam bu fonda 2.62 edi. Tanlangan qatorda fon navy, o'shanda oq to'g'ri. */}
            {n ? (collapsed
              ? <span className="absolute right-1 top-1 hidden h-2.5 w-2.5 rounded-full bg-amber lg:block" aria-hidden="true" />
              : null) : null}
            {n ? <span className={`rounded-full px-1.5 font-mono text-[11px] ${collapsed ? 'lg:hidden' : ''} ${on ? 'bg-white/20 text-white' : 'bg-amber text-ink'}`}>{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

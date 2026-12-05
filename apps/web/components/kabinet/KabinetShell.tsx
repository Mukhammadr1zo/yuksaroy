'use client';
/**
 * Kabinet qobig'i: chap menyu va ish maydoni. Egasi (2026-12-05): chap menyu yig'iladigan bo'lsin, keng sahifalar
 * (Oqim, Ro'yxat jadvali) uchun joy ochilsin. Yig'ilganda faqat belgilar qoladi; tanlov brauzerda eslab qolinadi.
 * Telefonda menyu avvalgidek tepada gorizontal qator (yig'ish faqat keng ekranda).
 */
import { useEffect, useState } from 'react';
import { SideNav } from './SideNav';

const KEY = 'ys-side-collapsed';

export function KabinetShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(localStorage.getItem(KEY) === '1'); }, []);
  const toggle = () => setCollapsed((c) => { localStorage.setItem(KEY, c ? '0' : '1'); return !c; });
  return (
    <div className={`mx-auto grid grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 sm:px-6 lg:py-8 ${collapsed ? 'max-w-[1440px] lg:grid-cols-[52px_minmax(0,1fr)]' : 'max-w-7xl lg:grid-cols-[190px_minmax(0,1fr)]'}`}>
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start"><SideNav collapsed={collapsed} onToggle={toggle} /></aside>
      <main id="main" className="min-w-0">{children}</main>
    </div>
  );
}

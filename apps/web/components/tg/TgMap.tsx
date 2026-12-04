'use client';
/**
 * Mini App xaritasi terminal obunasi bilan (egasi qarori 2026-11-29): obunachiga terminal nuqtalari va
 * kartalari (/paid/terminals), obunasizga terminal va shahobchalar chizilmaydi, toifa tugmasi ham yo'q.
 * Texnika va avto e'lonlari kartalari serverdan keladi (ular ochiq).
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { SearchLang } from '@yuksaroy/domain';
import { MapView } from '@/components/map/MapView';
import type { MapState } from '@/components/map/state';
import { api } from '@/lib/api';
import type { Page, TerminalCard } from '@/lib/types';
import { TerminalRow } from './bits';
import { useTerminalAccess } from './TerminalLock';

export function TgMap({ initial, cards, lang }: { initial: MapState; cards: Record<string, ReactNode>; lang: SearchLang }) {
  const a = useTerminalAccess();
  const [terms, setTerms] = useState<Record<string, ReactNode> | null>(null);

  useEffect(() => {
    if (!a?.on) return;
    // Koordinatasiz terminal (reestr shahobchasi) xaritada stansiya guruhida turadi, kartasi chizilmaydi
    api<Page<TerminalCard>>('/paid/terminals?limit=50').then((r) => {
      const out: Record<string, ReactNode> = {};
      for (const x of r.items) if (x.lat != null && x.lng != null) out[`terminal:${x.id}`] = <TerminalRow key={x.id} t={x} lang={lang} />;
      setTerms(out);
    }).catch(() => setTerms({}));
  }, [a?.on, lang]);

  // Xarita obuna bilinmaguncha chizilmaydi: aks holda terminal nuqtalari bir lahza ko'rinib yo'qolardi
  if (!a || (a.on && !terms)) return <div className="flex-1 animate-pulse bg-line/40" aria-busy="true" />;
  if (!a.on) {
    // Faqat terminal toifasi tanlangan havola (qidiruvdagi "Xaritada") obunasizga bo'sh xarita bermasin
    const cat = initial.cat.filter((c) => c !== 'terminal');
    return <MapView initial={{ ...initial, cat, free: false }} cards={cards} app noTerminals />;
  }
  return <MapView initial={initial} cards={{ ...terms, ...cards }} app />;
}

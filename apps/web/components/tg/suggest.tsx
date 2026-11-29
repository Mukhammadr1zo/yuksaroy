'use client';
/**
 * Erkin matnli maydon + takliflar ro'yxati (temir yo'l so'rovi formasi). StationSearch dan farqi:
 * qiymat oddiy matn, ro'yxatdan tanlash shart emas. Import va eksportda chet el stansiyasi
 * bazamizda yo'q, uni odam o'zi yozadi.
 *
 * Takliflar ikki manbadan: `local` (bo'sh maydonda ham ko'rinadi, masalan asosiy yuklar) va
 * `remote` (2 belgidan keyin, 200 ms kutib, bazadan). Bir xil nom ikki marta chiqmaydi.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { haptic } from './TgProvider';

export type Suggestion = { key: string; label: string; hint?: string };

export function SuggestInput({ value, onChange, placeholder, className, maxLength, local, remote, min = 2 }: {
  value: string; onChange: (v: string) => void; placeholder?: string; className: string; maxLength?: number;
  /** Mahalliy ro'yxat: matnga qarab o'zi saralaydi */
  local?: (q: string) => Suggestion[];
  /** Bazadan qidiruv */
  remote?: (q: string, signal: AbortSignal) => Promise<Suggestion[]>;
  min?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Suggestion[]>([]);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const q = value.trim();

  useEffect(() => {
    if (!open || !remote || q.length < min) { setFound([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => { remote(q, ctl.signal).then(setFound).catch(() => {}); }, 200);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q, open, remote, min]);

  useEffect(() => {
    const h = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', h);
    return () => document.removeEventListener('pointerdown', h);
  }, []);

  const seen = new Set<string>();
  const items = [...(local?.(q) ?? []), ...found]
    .filter((s) => { const k = s.label.toLowerCase(); if (seen.has(k) || k === q.toLowerCase()) return false; seen.add(k); return true; })
    .slice(0, 8);
  const pick = (s: Suggestion) => { haptic(); onChange(s.label); setOpen(false); setActive(-1); };

  return (
    <div ref={box} className="relative">
      <input
        role="combobox" aria-expanded={open && items.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
        className={className} value={value} maxLength={maxLength} placeholder={placeholder} autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        // Ro'yxatdan tanlash pointerdown da (preventDefault): fokus ketmaydi, shuning uchun bu tanlashga xalal bermaydi
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, items.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === 'Enter' && open && active >= 0 && items[active]) { e.preventDefault(); pick(items[active]!); }
          else if (e.key === 'Escape') setOpen(false);
        }}
      />
      {open && items.length > 0 ? (
        <ul id={`${id}-list`} role="listbox" className="absolute z-20 mt-1 max-h-64 w-full min-w-[220px] overflow-auto rounded-xl border border-line bg-white py-1 shadow-lg">
          {items.map((s, i) => (
            <li key={s.key} id={`${id}-${i}`} role="option" aria-selected={i === active}
              className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${i === active ? 'bg-teal-soft' : 'active:bg-sand'}`}
              onPointerDown={(e) => { e.preventDefault(); pick(s); }}>
              <span className="min-w-0 truncate">{s.label}</span>
              {s.hint ? <span className="shrink-0 font-mono text-[11px] text-muted">{s.hint}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * O'zbekiston temir yo'lida eng ko'p tashiladigan yuklar. Bazadagi ETSNG nomlari faqat ruscha va
 * mayda: "bug'doy" deb yozgan odam u yerda hech narsa topmaydi. Shu ro'yxat uch tilda turadi va bo'sh
 * maydonda birinchi bo'lib chiqadi; aniq ETSNG pozitsiyasi kerak bo'lsa yozilganda bazadan ham keladi.
 */
const MAIN_CARGO: Record<'uz' | 'ru' | 'en', string>[] = [
  { uz: "Ko'mir", ru: 'Уголь', en: 'Coal' },
  { uz: "Bug'doy", ru: 'Пшеница', en: 'Wheat' },
  { uz: 'Un', ru: 'Мука', en: 'Flour' },
  { uz: 'Sement', ru: 'Цемент', en: 'Cement' },
  { uz: 'Klinker', ru: 'Клинкер', en: 'Clinker' },
  { uz: 'Neft mahsulotlari', ru: 'Нефтепродукты', en: 'Oil products' },
  { uz: "Dizel yoqilg'isi", ru: 'Дизельное топливо', en: 'Diesel fuel' },
  { uz: 'Suyultirilgan gaz', ru: 'Сжиженный газ', en: 'Liquefied gas' },
  { uz: "Mineral o'g'itlar", ru: 'Минеральные удобрения', en: 'Mineral fertilizers' },
  { uz: 'Paxta tolasi', ru: 'Хлопок-волокно', en: 'Cotton fibre' },
  { uz: 'Qora metall', ru: 'Черные металлы', en: 'Ferrous metals' },
  { uz: 'Rangli metall', ru: 'Цветные металлы', en: 'Non-ferrous metals' },
  { uz: 'Metallolom', ru: 'Металлолом', en: 'Scrap metal' },
  { uz: 'Ruda', ru: 'Руда', en: 'Ore' },
  { uz: 'Oltingugurt', ru: 'Сера', en: 'Sulphur' },
  { uz: 'Kimyoviy mahsulotlar', ru: 'Химические грузы', en: 'Chemicals' },
  { uz: "Qum, shag'al", ru: 'Песок, щебень', en: 'Sand, gravel' },
  { uz: 'Qurilish materiallari', ru: 'Стройматериалы', en: 'Building materials' },
  { uz: "Yog'och", ru: 'Лесоматериалы', en: 'Timber' },
  { uz: 'Shakar', ru: 'Сахар', en: 'Sugar' },
  { uz: 'Meva va sabzavot', ru: 'Фрукты и овощи', en: 'Fruit and vegetables' },
  { uz: 'Konteyner', ru: 'Контейнер', en: 'Container' },
];

const fold = (s: string) => s.toLowerCase().replace(/[ʻʼ'`]/g, '');

/** Asosiy yuklar: bo'sh bo'lsa hammasi, yozilsa uchala tildagi nomi bo'yicha. */
export const mainCargo = (lang: 'uz' | 'ru' | 'en') => (q: string): Suggestion[] => {
  const f = fold(q);
  return MAIN_CARGO.filter((c) => !f || Object.values(c).some((n) => fold(n).includes(f)))
    .map((c) => ({ key: `m-${c.uz}`, label: c[lang] }));
};

/** ETSNG pozitsiyalari bazadan (nomi ruscha, katta harfda saqlangan: jumla shakliga keltiriladi). */
export async function cargoTypes(q: string, signal: AbortSignal): Promise<Suggestion[]> {
  const r = await fetch(`/api/v1/cargo-types?q=${encodeURIComponent(q)}&limit=6`, { signal });
  if (!r.ok) return [];
  const rows = (await r.json()) as { id: string; code: string; name: string; nameUz: string | null }[];
  return rows.map((c) => {
    const n = c.nameUz ?? c.name;
    return { key: `e-${c.id}`, label: n.charAt(0) + n.slice(1).toLowerCase(), hint: c.code };
  });
}

/** Stansiyalar bazasi (O'zbekiston): lotin, kirill va ESR kodi bo'yicha. */
export const stations = (lang: 'uz' | 'ru' | 'en') => async (q: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const r = await fetch(`/api/v1/stations?q=${encodeURIComponent(q)}&limit=8`, { signal });
  if (!r.ok) return [];
  const rows = (await r.json()) as { id: string; esrCode: string | null; nameUz: string; nameRu: string | null }[];
  return rows.map((s) => ({ key: s.id, label: lang === 'ru' && s.nameRu ? s.nameRu : s.nameUz, hint: s.esrCode ?? undefined }));
};

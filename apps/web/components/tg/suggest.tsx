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
import type { WagonType } from '@yuksaroy/domain';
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

/**
 * Yuk turiga qarab vagon tavsiyasi: birinchisi asosiy, qolgani muqobil. Kalit so'z o'zagi uch tilda
 * (bazadagi ETSNG nomlari ruscha bo'lgani uchun ruscha o'zak ham bor). Kirillda \b ishlamaydi, shuning
 * uchun oddiy includes. Tartib muhim: "Мука пшеничная" bug'doy emas, un; "металлолом" oddiy metall emas.
 */
const WAGON_RULES: { stems: string[]; w: WagonType[] }[] = [
  { stems: ['un', 'мук', 'flour'], w: ['COVERED', 'HOPPER'] },
  { stems: ['komir', 'угол', 'угл', 'coal', 'кокс', 'coke'], w: ['GONDOLA'] },
  { stems: ['bugdoy', 'don', 'arpa', 'makkajo', 'пшен', 'зерн', 'ячмен', 'кукуруз', 'wheat', 'grain', 'barley', 'maize', 'corn'], w: ['HOPPER', 'COVERED'] },
  { stems: ['sement', 'цемент', 'cement'], w: ['HOPPER', 'COVERED'] },
  { stems: ['klinker', 'клинкер', 'clinker'], w: ['HOPPER', 'GONDOLA'] },
  { stems: ['gaz', 'газ', 'gas', 'пропан', 'propane'], w: ['TANK'] },
  { stems: ['neft', 'dizel', 'benzin', 'yoqilg', 'mazut', 'нефт', 'бензин', 'дизел', 'топлив', 'мазут', 'oil', 'diesel', 'petrol', 'fuel'], w: ['TANK'] },
  { stems: ['ogit', 'удобр', 'fertil', 'карбамид', 'аммиач', 'karbamid', 'selitra', 'селитр'], w: ['HOPPER', 'COVERED'] },
  { stems: ['paxta', 'хлоп', 'cotton'], w: ['COVERED'] },
  { stems: ['metallolom', 'лом', 'scrap'], w: ['GONDOLA'] },
  { stems: ['rangli', 'цветн', 'non-ferrous', 'mis', 'медь', 'copper', 'алюмин', 'alumin', 'цинк', 'zinc'], w: ['COVERED', 'GONDOLA'] },
  { stems: ['metall', 'металл', 'prokat', 'прокат', 'armatura', 'арматур', 'quvur', 'труб', 'pipe', 'steel', 'сталь', 'чугун'], w: ['GONDOLA', 'PLATFORM'] },
  { stems: ['ruda', 'руд', 'ore', 'konsentrat', 'концентрат'], w: ['GONDOLA', 'HOPPER'] },
  { stems: ['oltingugurt', 'сера', 'серы', 'sulphur', 'sulfur'], w: ['GONDOLA', 'HOPPER'] },
  { stems: ['kimyo', 'хими', 'chemical', 'kislota', 'кислот', 'acid'], w: ['TANK', 'COVERED'] },
  { stems: ['qum', 'shagal', 'песок', 'песк', 'щеб', 'гравий', 'sand', 'gravel', 'tosh', 'камен'], w: ['GONDOLA'] },
  { stems: ['qurilish', 'строй', 'building', 'gisht', 'кирпич', 'brick', 'beton', 'бетон', 'shifer', 'шифер'], w: ['GONDOLA', 'PLATFORM', 'COVERED'] },
  { stems: ['yogoch', 'лес', 'древес', 'пиломат', 'timber', 'wood', 'lumber', 'taxta'], w: ['PLATFORM', 'GONDOLA'] },
  { stems: ['shakar', 'сахар', 'sugar', 'guruch', 'рис', 'rice'], w: ['COVERED'] },
  { stems: ['meva', 'sabzavot', 'фрукт', 'овощ', 'fruit', 'vegetabl', 'gosht', 'мяс', 'meat', 'baliq', 'рыб', 'fish'], w: ['REFRIGERATOR'] },
  { stems: ['konteyner', 'контейнер', 'container'], w: ['PLATFORM'] },
  { stems: ['avtomobil', 'автомоб', 'vehicle', 'texnika', 'техник', 'machinery', 'uskuna', 'оборуд', 'equipment'], w: ['PLATFORM', 'COVERED'] },
];

/** Yuk nomidan tavsiya etilgan vagon turlari; mos qoida bo'lmasa bo'sh. */
export function wagonsFor(cargo: string): WagonType[] {
  const f = fold(cargo.trim());
  if (f.length < 2) return [];
  // Juda qisqa o'zak (un, lom) faqat so'z boshida: "Paxta tolasi" ichidagi "un" tufayli un deb olinmasin
  const words = f.split(/[\s,.;()/-]+/).filter(Boolean);
  const hit = (s: string) => (s.length <= 3 ? words.some((w) => w.startsWith(s)) : f.includes(s));
  return WAGON_RULES.find((r) => r.stems.some(hit))?.w ?? [];
}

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

/**
 * Stansiyalar: O'zbekiston bazasi (lotin, kirill, ESR) va chet el ro'yxati (Qozog'iston, Rossiya,
 * Turkmaniston, Xitoy, Afg'oniston, Eron...). foreignFirst: import so'rovining "qayerdan" va eksportning
 * "qayerga" maydoni, u yerda chet el stansiyasi kutiladi. Har biri 5 tadan, jami 8.
 */
export const stations = (lang: 'uz' | 'ru' | 'en', foreignFirst = false) => async (q: string, signal: AbortSignal): Promise<Suggestion[]> => {
  const get = async <T,>(u: string): Promise<T[]> => { try { const r = await fetch(u, { signal }); return r.ok ? ((await r.json()) as T[]) : []; } catch { return []; } };
  const [uz, fx] = await Promise.all([
    get<{ id: string; esrCode: string | null; nameUz: string; nameRu: string | null }>(`/api/v1/stations?q=${encodeURIComponent(q)}&limit=5`),
    get<{ n: string; c: string | null; e: string | null }>(`/api/v1/foreign-stations?q=${encodeURIComponent(q)}&limit=5`),
  ]);
  const a = uz.map((s) => ({ key: s.id, label: lang === 'ru' && s.nameRu ? s.nameRu : s.nameUz, hint: ['UZ', s.esrCode].filter(Boolean).join(' ') }));
  const b = fx.map((s, i) => ({ key: `f-${i}-${s.n}`, label: s.n, hint: [s.c, s.e].filter(Boolean).join(' ') || undefined }));
  return (foreignFirst ? [...b, ...a] : [...a, ...b]).slice(0, 8);
};

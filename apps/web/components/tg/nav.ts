// Mini App tab paneli: to'rt ildiz va har bir yo'l qaysi tabga tegishli. Yo'llar til prefiksisiz (usePathname shunday beradi).
// 2026-12-05 (egasi): Qidiruv va Xarita tab emas. Ular asosan terminallar uchun edi, terminallar endi alohida obuna, xizmatlarga
// bosh sahifa plitkalaridan kiriladi. Eng ko'p ishlatiladigan vagon qidiruvi o'z tabini oldi.
export type TabKey = 'home' | 'wagon' | 'my' | 'profile';

export const TAB_ROOT: Record<TabKey, string> = { home: '/tg', wagon: '/tg/wagon', my: '/tg/my', profile: '/tg/profile' };

// Tartib muhim: /tg/urgent/... (tafsilot va takliflar) Ishlarimga, /tg/urgent o'zi (forma) esa bosh sahifaga tegishli.
// Temir yo'l so'rovi: forma (/tg/rail/new) bosh sahifada, ro'yxat va tafsilot Ishlarimda
const RULES: [RegExp, TabKey][] = [
  [/^\/tg\/(wagon|fleet)(\/|$)/, 'wagon'],
  [/^\/tg\/rail\/new(\/|$)/, 'home'],
  [/^\/tg\/urgent\/./, 'my'],
  [/^\/tg\/(my|orders|listings|rail)(\/|$)/, 'my'],
  [/^\/tg\/(profile|subscription)(\/|$)/, 'profile'],
];

/** Yo'l -> tab. Tanilmagan yo'l (qidiruv, xarita, katalog, /tg/urgent) bosh sahifa tabida. */
export function tabOf(pathname: string): TabKey {
  const p = pathname.replace(/\/+$/, '') || '/';
  for (const [re, k] of RULES) if (re.test(p)) return k;
  return 'home';
}

/**
 * Vagon operatori (biznes, turlari tanlanmagan yoki vagon egasi): pastki "Vagon" tabi uning parki (/tg/fleet),
 * egasi 2026-12-05: admin tasdiqlagach parkka bosh sahifa orqali kirish noqulay edi.
 */
export const isOperator = (me: { audience?: string | null; bizKinds?: string[] } | null | undefined) =>
  me?.audience === 'BUSINESS' && (!me.bizKinds?.length || me.bizKinds.includes('ASSET_OWNER'));

/** Ildiz sahifami (query hisobga olinmaydi). /tg/fleet operatorda Vagon tabining ildizi. */
export const isTabRoot = (pathname: string) => [...Object.values(TAB_ROOT), '/tg/fleet'].includes(pathname.replace(/\/+$/, ''));

/**
 * Haqiqiy query bormi. So'rov hisoblanmaydi: xarita kamerasi (c, z, manzilga o'zi yoziladi), bo'sh qiymat (?q=) va
 * Telegram ochilishda qo'shadigan tgWebAppStartParam. Aks holda ildiz sahifada Orqaga tugmasi chiqib qolardi.
 */
export function hasRealQuery(pathname: string, search: string) {
  const q = new URLSearchParams(search);
  q.delete('tgWebAppStartParam');
  if (pathname.replace(/\/+$/, '') === '/tg/map') { q.delete('c'); q.delete('z'); }
  let real = false;
  q.forEach((v) => { if (v) real = true; });
  return real;
}

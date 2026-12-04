// Vagon operatori ish joyi (egasi 2026-12-05): park ma'lumotidan qaror uchun yordamchi qoidalar.
import type { WagonType } from './listing';

/**
 * Vagon turi 8 xonali raqamning birinchi raqamidan (1520 mm tizimidagi raqamlash): 2 yopiq, 4 platforma,
 * 6 yarim vagon, 7 sisterna, 8 izotermik. 5 (xususiy), 9 (boshqa: xopper, sementovoz) va qolganlari turini
 * raqam aytmaydi: null (taxmin qilinmaydi).
 */
export function wagonTypeByNo(no: string): WagonType | null {
  if (!/^\d{8}$/.test(no)) return null;
  return ({ '2': 'COVERED', '4': 'PLATFORM', '6': 'GONDOLA', '7': 'TANK', '8': 'REFRIGERATOR' } as Record<string, WagonType>)[no[0]!] ?? null;
}

/** Tutuq belgilari, qo'shtirnoq, qavs, tinish va bo'shliq: stansiya kalitida tashlanadi. */
const APOS = [0x2bb, 0x2bc, 0x2018, 0x2019, 0xab, 0xbb].map((c) => String.fromCharCode(c)).join('');
const NOISE = new RegExp(`[${APOS}'"().,\\-\\s\`]`, 'g');

/**
 * Stansiya nomi kaliti: spravkadagi (kirill) va so'rovdagi (lotin yoki kirill) nomlar bitta stansiyaga
 * tushishi uchun. Kichik harf, e/yo bir xil, tutuq belgi, bo'shliq va tinish belgilari tashlanadi.
 */
export function stationKey(name: string | null | undefined): string {
  return (name ?? '').toLowerCase().replace(/ё/g, 'е').replace(NOISE, '');
}

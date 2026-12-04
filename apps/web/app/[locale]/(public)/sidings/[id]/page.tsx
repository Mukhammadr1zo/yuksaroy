import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { getPathname } from '@/i18n/navigation';
import { isLocked, uapiOrLocked } from '@/lib/server-api';

/**
 * Shahobcha yo'l endi alohida tur emas, temir yo'l yuk terminali.
 * Eski havolalar (qidiruv natijalari, tashqi saytlar) yo'qolmasin uchun bu yo'l
 * id bo'yicha slugni topib, terminal sahifasiga 308 bilan o'tkazadi.
 */
export default async function SidingRedirect({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const s = await uapiOrLocked<{ slug: string }>(`/sidings/${id}`);
  // Obunasizga slug berilmaydi (nomdan yasalgan, 2026-11-29): terminallar ro'yxatiga (u yerda obuna taklifi)
  if (isLocked(s)) redirect(getPathname({ locale, href: '/terminals' }));
  if (!s?.slug) notFound();
  permanentRedirect(getPathname({ locale, href: `/terminals/${s.slug}` }));
}

// Telegram Mini App ichida obuna: kabinet cookie'si bu yerda yo'q, tashqi brauzerda ochilsa odam
// kirish oynasiga tushardi. Karta bitta, sessiyani api() o'zi (Bearer) biladi.
// ?plan=terminal: terminal devoridan kelgan odamga terminal tarifi oldindan tanlangan (2026-11-29).
import { SubscriptionCard } from '@/components/subscription/SubscriptionCard';

export default async function TgSubscriptionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { plan } = await searchParams;
  return (
    <main id="main" className="mx-auto max-w-md px-4 pb-8 pt-4">
      <SubscriptionCard grant={plan === 'terminal' ? 'TERMINAL' : undefined} />
    </main>
  );
}

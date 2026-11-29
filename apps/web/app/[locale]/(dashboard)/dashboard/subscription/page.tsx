import { SubscriptionCard } from '@/components/subscription/SubscriptionCard';

// ?plan=terminal: terminal devoridan kelgan odamga terminal tarifi oldindan tanlangan (2026-11-29)
export default async function SubscriptionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { plan } = await searchParams;
  return <SubscriptionCard grant={plan === 'terminal' ? 'TERMINAL' : undefined} />;
}

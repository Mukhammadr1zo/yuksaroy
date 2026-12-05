import { Header } from '@/components/site/Header';
import { KabinetShell } from '@/components/kabinet/KabinetShell';
import { SessionGuard } from '@/components/kabinet/SessionGuard';
import { ConsentModal } from '@/components/legal/ConsentGate';

// Kabinet alohida qobiq emas: sayt sarlavhasi va futeri shu yerda ham turadi, foydalanuvchi
// bir bosishda katalogga qaytadi. Chap menyu faqat ish sahifalarida.
export const metadata = { robots: { index: false, follow: false } };

export default function KabinetLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      {/* Chap menyu yig'iladi (KabinetShell, client) */}
      <KabinetShell>{children}</KabinetShell>
      <SessionGuard />
      {/* Oferta va ma'lumotlarga rozilik: joriy versiyaga rozi bo'lmagan kirgan foydalanuvchiga */}
      <ConsentModal />
    </>
  );
}

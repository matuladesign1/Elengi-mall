import { staffPage } from '@/lib/supabase-server';
import { PageHead } from '@/components/ui';
import NewSellerForm from '@/components/NewSellerForm';

export const metadata = { title: 'Ajouter un vendeur' };

export default async function NewSeller() {
  await staffPage('sellers.verify');
  return (
    <>
      <PageHead title="Ajouter un vendeur" sub={<a href="/admin/boutiques">← Tous les vendeurs</a>} />
      <NewSellerForm />
    </>
  );
}

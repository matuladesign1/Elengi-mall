import { staffPage } from '@/lib/supabase-server';
import { PageHead } from '@/components/ui';
import NewSellerForm from '@/components/NewSellerForm';

export const metadata = { title: 'Ajouter un vendeur' };

// Ouvert depuis une candidature (?candidature=<id>) : le formulaire reprend ses informations
export default async function NewSeller({ searchParams }) {
  const s = await staffPage('sellers.verify');
  const sp = await searchParams;
  let prefill = null;
  if (sp?.candidature) {
    const { data } = await s.supabase.from('seller_applications').select('id, full_name, email, phone_country, phone, company_name, business_type, city, products, status').eq('id', sp.candidature).maybeSingle();
    if (data && ['pending', 'contacted'].includes(data.status)) prefill = data;
  }
  return (
    <>
      <PageHead title={prefill ? `Accepter la candidature de ${prefill.company_name}` : 'Ajouter un vendeur'} sub={<a href={prefill ? '/admin/candidatures' : '/admin/boutiques'}>{prefill ? '← Candidatures' : '← Tous les vendeurs'}</a>} />
      <NewSellerForm prefill={prefill} />
    </>
  );
}

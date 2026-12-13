// Espace vendeur · facture d'abonnement imprimable
import { redirect, notFound } from 'next/navigation';
import { getSession, myStore } from '@/lib/supabase-server';
import SubscriptionInvoice from '@/components/finance/SubscriptionInvoice';

export const metadata = { title: 'Facture d’abonnement' };
export const dynamic = 'force-dynamic';

export default async function InvoicePage({ params }) {
  const { id } = await params;
  const s = await getSession();
  const b = await myStore(s);
  if (!b) redirect('/vendeur');
  const { data: inv, error } = await s.supabase.rpc('subscription_invoice', { p_invoice: id });
  if (error || !inv || inv.store_id !== b.id) notFound();
  return <SubscriptionInvoice inv={inv} back="/vendeur/abonnement" />;
}

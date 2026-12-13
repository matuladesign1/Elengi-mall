// Console · facture d'abonnement imprimable
import { notFound } from 'next/navigation';
import { staffPage } from '@/lib/supabase-server';
import SubscriptionInvoice from '@/components/finance/SubscriptionInvoice';

export const metadata = { title: 'Facture d’abonnement' };
export const dynamic = 'force-dynamic';

export default async function InvoicePage({ params }) {
  const { id } = await params;
  const s = await staffPage('payments.read');
  const { data: inv, error } = await s.supabase.rpc('subscription_invoice', { p_invoice: id });
  if (error || !inv) notFound();
  return <SubscriptionInvoice inv={inv} back="/admin/monetisation/abonnements" />;
}

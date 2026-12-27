// Page publique d'un live (lien partagé) : vidéo, commentaires en direct et produits présentés.
// Pour commenter, envoyer des cadeaux ou acheter, le spectateur ouvre l'application Elengi Mall.
import { notFound } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';
import LiveWatch from './LiveWatch';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const s = await getSession();
  const { data } = await s.supabase.rpc('live_open', { p_stream: id });
  return { title: data ? `${data.title} · Elengi Live` : 'Elengi Live', robots: { index: false } };
}

export default async function LivePage({ params }) {
  const { id } = await params;
  const s = await getSession();
  const { data } = await s.supabase.rpc('live_open', { p_stream: id });
  if (!data) notFound();
  return <LiveWatch live={data} />;
}

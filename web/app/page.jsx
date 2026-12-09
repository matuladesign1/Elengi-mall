import { redirect } from 'next/navigation';
import { getSession } from '@/lib/supabase-server';

export default async function Home() {
  const s = await getSession();
  if (!s.user) redirect('/connexion');
  redirect(s.staff ? '/admin' : '/vendeur');
}

import { NextResponse } from 'next/server';
import { serverClient } from '@/lib/supabase-server';

// Lien de confirmation d'e-mail ou de réinitialisation : échange du code contre une session
export async function GET(request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  if (code) {
    const supabase = await serverClient();
    await supabase.auth.exchangeCodeForSession(code);
  }
  return NextResponse.redirect(new URL('/', url.origin));
}

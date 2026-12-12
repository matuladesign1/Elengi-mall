'use client';
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createBrowserClient } from '@supabase/ssr';
import { Suspense } from 'react';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState('in');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  // Lien d'invitation d'un vendeur arrivé ici : la page « Bienvenue » ouvre la session et fait choisir le mot de passe
  useEffect(() => {
    if (/(^|[#&])type=(invite|recovery)(&|$)/.test(window.location.hash) && /access_token=/.test(window.location.hash)) window.location.replace(`/bienvenue${window.location.hash}`);
  }, []);

  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    setBusy(true); setMsg(null);
    const email = String(f.get('email')).trim(), password = String(f.get('password'));
    if (mode === 'in') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) { setMsg({ err: error.message === 'Invalid login credentials' ? 'E-mail ou mot de passe incorrect.' : error.message }); setBusy(false); return; }
      const suite = params.get('suite') ?? '';
      router.replace(suite.startsWith('/') && !suite.startsWith('//') && !suite.startsWith('/\\') ? suite : '/');
      router.refresh();
    } else {
      const { error } = await supabase.auth.signUp({
        email, password,
        options: { data: { full_name: String(f.get('name') || '').trim(), lang: 'fr' }, emailRedirectTo: `${location.origin}/auth/callback` },
      });
      setBusy(false);
      setMsg(error ? { err: error.message } : { ok: 'Compte créé. Ouvrez le lien reçu par e-mail pour confirmer votre adresse, puis connectez-vous.' });
    }
  }

  return (
    <main className="auth">
      <section className="auth-card">
        <p className="lockup"><img src="/icon.png" alt="" width="40" height="40" /><span>Elengi Mall</span></p>
        {params.get('suite') === '/suppression-compte' ? (
          <>
            <h1>Connexion</h1>
            <p className="sub">Connectez-vous avec l’adresse e-mail et le mot de passe du compte Elengi Mall à supprimer.</p>
          </>
        ) : (
          <>
            <h1>{mode === 'in' ? 'Connexion à l’espace professionnel' : 'Créer un compte professionnel'}</h1>
            <p className="sub">Équipe ELENGI et vendeurs. Les acheteurs utilisent l’application mobile.</p>
          </>
        )}
        <form onSubmit={submit} className="stack">
          {mode === 'up' && <label>Nom complet<input name="name" required autoComplete="name" /></label>}
          <label>Adresse e-mail<input name="email" type="email" required autoComplete="email" /></label>
          <label>Mot de passe<input name="password" type="password" required minLength={8} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} /></label>
          {msg?.err && <p className="flash err" role="alert">{msg.err}</p>}
          {msg?.ok && <p className="flash ok" role="status">{msg.ok}</p>}
          <button className="btn" disabled={busy}>{busy ? 'Patientez…' : mode === 'in' ? 'Se connecter' : 'Créer le compte'}</button>
        </form>
        <button className="linkish" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setMsg(null); }}>
          {mode === 'in' ? 'Pas encore de compte ? Créer un compte' : 'Déjà inscrit ? Se connecter'}
        </button>
      </section>
    </main>
  );
}

export default function Page() {
  return <Suspense><LoginForm /></Suspense>;
}

'use client';
// Lien d'invitation d'un vendeur ajouté par l'équipe : le lien ouvre une session, le vendeur choisit son mot de passe.
import { useEffect, useMemo, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

export default function Welcome() {
  const supabase = useMemo(() => createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY), []);
  const [state, setState] = useState('loading');
  const [err, setErr] = useState('');
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    (async () => {
      const h = new URLSearchParams(window.location.hash.slice(1));
      if (h.get('type') === 'recovery' || new URLSearchParams(window.location.search).get('type') === 'recovery') setRecovery(true);
      if (h.get('access_token') && h.get('refresh_token')) {
        const { error } = await supabase.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') });
        history.replaceState(null, '', '/bienvenue');
        setState(error ? 'expired' : 'ready');
        return;
      }
      const code = new URLSearchParams(window.location.search).get('code');
      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        history.replaceState(null, '', '/bienvenue');
        setState(error ? 'expired' : 'ready');
        return;
      }
      const { data } = await supabase.auth.getUser();
      setState(data.user ? 'ready' : 'expired');
    })();
  }, []);

  async function submit(e) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const p1 = String(f.get('password')), p2 = String(f.get('confirm'));
    if (p1.length < 8) { setErr('Le mot de passe doit contenir au moins 8 caractères.'); return; }
    if (p1 !== p2) { setErr('Les deux mots de passe ne sont pas identiques.'); return; }
    setState('saving'); setErr('');
    const { error } = await supabase.auth.updateUser({ password: p1 });
    if (error) { setErr(error.message); setState('ready'); return; }
    if (recovery) { setState('changed'); return; }
    window.location.replace('/vendeur');
  }

  return (
    <main className="auth">
      <section className="auth-card">
        <p className="lockup"><img src="/icon.png" alt="" width="40" height="40" /><span>Elengi Mall</span></p>
        <h1>{recovery ? 'Nouveau mot de passe' : 'Bienvenue sur Elengi Mall'}</h1>
        {state === 'loading' && <p className="sub">Ouverture de votre invitation…</p>}
        {state === 'changed' && <p className="flash ok">Mot de passe changé. Retournez dans l’application Elengi Mall et connectez-vous avec votre nouveau mot de passe.</p>}
        {state === 'expired' && <p className="sub">Ce lien d’invitation n’est plus valide. Demandez un nouveau lien à l’équipe Elengi Mall, ou <a href="/connexion">connectez-vous</a>.</p>}
        {(state === 'ready' || state === 'saving') && (
          <form onSubmit={submit} className="stack">
            <p className="sub">{recovery ? 'Choisissez le nouveau mot de passe de votre compte Elengi Mall.' : 'Choisissez le mot de passe de votre compte vendeur.'}</p>
            {err && <p className="flash err">{err}</p>}
            <label>Mot de passe<input name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
            <label>Confirmer le mot de passe<input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></label>
            <button className="btn" disabled={state === 'saving'}>{state === 'saving' ? 'Enregistrement…' : recovery ? 'Enregistrer le mot de passe' : 'Ouvrir mon espace vendeur'}</button>
          </form>
        )}
      </section>
    </main>
  );
}

'use client';
// Suppression du compte depuis le web (même service que le bouton de l'application).
import { useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

export default function DeleteAccount({ email }) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const ok = typed.trim().toUpperCase() === 'SUPPRIMER';

  async function remove(e) {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setErr('');
    const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const { error } = await supabase.functions.invoke('delete-account', { body: { confirm: 'DELETE' } });
    if (error) {
      setBusy(false);
      setErr('La suppression n’a pas abouti. Réessayez dans quelques minutes ou contactez l’assistance : votre compte n’a pas été supprimé.');
      return;
    }
    await supabase.auth.signOut();
    setDone(true);
  }

  if (done) {
    return <p className="flash ok" role="status">Votre compte a été supprimé et vous avez été déconnecté. Vous pouvez désinstaller l’application.</p>;
  }
  return (
    <form onSubmit={remove} className="stack legal-delete">
      <p>Connecté avec <b>{email}</b>. Pour confirmer, tapez <b>SUPPRIMER</b> ci-dessous.</p>
      <label>Confirmation<input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" aria-describedby="delete-help" /></label>
      <p id="delete-help" className="muted">La suppression est immédiate et définitive.</p>
      {err && <p className="flash err" role="alert">{err}</p>}
      <div><button className="btn danger" disabled={!ok || busy}>{busy ? 'Suppression…' : 'Supprimer définitivement mon compte'}</button></div>
    </form>
  );
}

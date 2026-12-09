'use client';
// Envoi direct du fichier vers Supabase Storage (droits vérifiés par les règles du dossier), puis enregistrement côté serveur.
import { useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';

export default function Uploader({ bucket, folder, action, fields = {}, accept = 'image/*', label = 'Ajouter un fichier', back, choice }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const select = useRef(null);

  async function onChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true); setError('');
    const supabase = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
    const path = `${folder}/${crypto.randomUUID()}.${ext}`;
    const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type, upsert: false });
    if (upErr) { setError(upErr.message); setBusy(false); e.target.value = ''; return; }
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
    if (choice) fd.append(choice.name, select.current.value);
    fd.append('path', path);
    fd.append('_back', back);
    await action(fd);
  }

  return (
    <div className="uploader">
      {choice && (
        <select ref={select} aria-label={choice.label} defaultValue={Object.keys(choice.options)[0]}>
          {Object.entries(choice.options).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      )}
      <label className={`btn ghost${busy ? ' busy' : ''}`}>
        {busy ? 'Envoi en cours…' : label}
        <input type="file" accept={accept} onChange={onChange} disabled={busy} hidden />
      </label>
      {error && <span className="field-err" role="alert">{error}</span>}
    </div>
  );
}

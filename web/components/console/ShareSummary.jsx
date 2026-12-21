'use client';
// Partage de « L'essentiel » en texte : fenêtre de partage du téléphone (WhatsApp, e-mail…), sinon copie.
import { useState } from 'react';
import Icon from './Icon';

export default function ShareSummary({ text, lang = 'fr' }) {
  const en = lang === 'en';
  const [state, setState] = useState('');
  async function share() {
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(text);
      setState('ok');
    } catch (e) {
      if (e?.name === 'AbortError') return; // fenêtre de partage refermée
      setState('ko');
    }
    setTimeout(() => setState(''), 2500);
  }
  const label = state === 'ok' ? (en ? 'Copied' : 'Copié') : state === 'ko' ? (en ? 'Could not copy' : 'Copie impossible') : (en ? 'Share' : 'Partager');
  return <button type="button" className="m-btn no-print" onClick={share}><Icon name={state === 'ok' ? 'check' : 'share'} size={16} /><span role="status">{label}</span></button>;
}

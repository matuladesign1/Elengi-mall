'use client';
// Valeur exacte d'un point de graphique, au survol de la souris ou au toucher du doigt (attribut data-tip).
// Un seul composant par page : il suit tous les graphiques.
import { useEffect, useState } from 'react';

export default function ChartTips() {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let on = null;
    const find = (e) => (e.target instanceof Element ? e.target.closest('[data-tip]') : null);
    const show = (el) => {
      if (el === on) return;
      on?.classList.remove('tip-on');
      on = el;
      if (!el) { setTip(null); return; }
      el.classList.add('tip-on');
      const r = el.getBoundingClientRect();
      const half = Math.min(130, window.innerWidth / 2 - 8);
      setTip({ text: el.getAttribute('data-tip'), x: Math.min(Math.max(r.left + r.width / 2, half + 8), window.innerWidth - half - 8), y: r.top, below: r.top < 90, bottom: r.bottom });
    };
    const move = (e) => { if (e.pointerType === 'mouse') show(find(e)); };
    const down = (e) => { if (e.pointerType !== 'mouse') show(find(e)); };
    const hide = () => show(null);
    const key = (e) => { if (e.key === 'Escape') hide(); };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, { capture: true });
    };
  }, []);
  if (!tip) return null;
  return <div className={`g-tip${tip.below ? ' below' : ''}`} style={{ left: tip.x, top: tip.below ? tip.bottom : tip.y }} aria-hidden="true">{tip.text}</div>;
}

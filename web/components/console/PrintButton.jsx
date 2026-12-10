'use client';
import Icon from './Icon';

// Ouvre la boîte d'impression du navigateur (« Enregistrer en PDF » y est proposé)
export default function PrintButton({ label }) {
  return (
    <button type="button" className="m-btn" onClick={() => window.print()}>
      <Icon name="print" size={16} />{label}
    </button>
  );
}

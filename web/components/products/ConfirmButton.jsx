'use client';
// Bouton d'envoi qui demande confirmation
import Icon from '@/components/console/Icon';
export default function ConfirmButton({ text, icon, children, className = 'm-btn', ...rest }) {
  return <button type="submit" className={className} onClick={(e) => { if (!window.confirm(text)) e.preventDefault(); }} {...rest}>{icon ? <Icon name={icon} size={15} /> : null}{children}</button>;
}

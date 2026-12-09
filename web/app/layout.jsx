import { Figtree, Saira } from 'next/font/google';
import './globals.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-figtree', display: 'swap' });
const saira = Saira({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-saira', display: 'swap' });

export const metadata = {
  title: { default: 'Elengi Mall · Espace professionnel', template: '%s · Elengi Mall' },
  description: 'Console d’administration et espace vendeur Elengi Mall.',
  icons: { icon: '/icon.png' },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="fr" className={`${figtree.variable} ${saira.variable}`}>
      <body>{children}</body>
    </html>
  );
}

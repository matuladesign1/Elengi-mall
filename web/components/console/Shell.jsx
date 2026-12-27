'use client';
// Coque de la console : barre latérale repliable (sections A à R, recherche de modules), barre du haut
// (recherche globale, langue, thème sombre/clair, notifications, menu de la personne), tiroir sur mobile.
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import Icon from './Icon';
import ChartTips from './ChartTips';
import TableCards from './TableCards';

const T = {
  fr: { console: 'Console d’administration globale', modules: 'Rechercher un module…', none: 'Aucun module', search: 'Rechercher une commande, une personne, une boutique, un produit…',
    notif: 'Notifications', nothing: 'Rien en attente', all: 'Tout voir', theme_dark: 'Thème sombre', theme_light: 'Thème clair', seller: 'Espace vendeur',
    out: 'Se déconnecter', menu: 'Menu', collapse: 'Replier le menu', expand: 'Déplier le menu', lang: 'English' },
  en: { console: 'Global Super Administration Console', modules: 'Search modules…', none: 'No module', search: 'Search orders, people, stores, products…',
    notif: 'Notifications', nothing: 'Nothing pending', all: 'See all', theme_dark: 'Dark theme', theme_light: 'Light theme', seller: 'Seller space',
    out: 'Sign out', menu: 'Menu', collapse: 'Collapse menu', expand: 'Expand menu', lang: 'Français' },
};

const setCookie = (k, v) => { document.cookie = `${k}=${v}; path=/; max-age=31536000; samesite=lax`; };
const active = (path, href, home) => {
  const base = href.split('?')[0];
  return base === home ? path === home : path === base || path.startsWith(base + '/');
};

function Sidebar({ menu, lang, t, collapsed, onExpand, onNavigate, home, subtitle }) {
  const path = usePathname();
  const [q, setQ] = useState('');
  const current = menu.find((s) => s.items.some((i) => active(path, i.href, home)))?.key;
  // Une seule entrée allumée : la plus précise (« Importer » plutôt que « Produits »)
  const best = menu.flatMap((s) => s.items).filter((i) => !i.href.includes('?') && active(path, i.href, home)).reduce((a, i) => (i.href.length > a.length ? i.href : a), '');
  const [open, setOpen] = useState(() => new Set(current ? [current] : ['main']));
  useEffect(() => { if (current) setOpen((o) => (o.has(current) ? o : new Set([...o, current]))); }, [current]);
  const needle = q.trim().toLowerCase();
  const shown = useMemo(() => (needle
    ? menu.map((s) => ({ ...s, items: s.items.filter((i) => `${i.fr} ${i.en} ${s.fr} ${s.en}`.toLowerCase().includes(needle)) })).filter((s) => s.items.length)
    : menu), [menu, needle]);
  const toggle = (k) => {
    if (collapsed) { onExpand(); setOpen(new Set([k])); return; }
    setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  };
  return (
    <aside className="c-side" aria-label={t.menu}>
      <Link href={home} className="c-brand" onClick={onNavigate}>
        <img src="/icon.png" alt="" width="36" height="36" />
        <span><b>Elengi Mall</b><small>{subtitle?.[lang] ?? t.console}</small></span>
      </Link>
      {!collapsed && (
        <label className="c-modsearch">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.modules} aria-label={t.modules} />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Effacer"><Icon name="x" size={14} /></button>}
        </label>
      )}
      <nav className="c-nav">
        {shown.length === 0 && <p className="c-none">{t.none}</p>}
        {shown.map((s) => {
          const isOpen = needle ? true : open.has(s.key);
          const here = s.key === current;
          return (
            <div key={s.key} className={`c-sec${here ? ' here' : ''}`}>
              <button type="button" className="c-sec-head" onClick={() => toggle(s.key)} aria-expanded={isOpen} title={collapsed ? s[lang] : undefined}>
                <Icon name={s.icon} size={19} />
                <span className="c-sec-label">{s[lang]}</span>
                {s.n > 0 && <span className="c-count c-count-sec" aria-label={`${s.n}`}>{s.n > 99 ? '99+' : s.n}</span>}
                <Icon name="chevron" size={15} className={`c-chev${isOpen ? ' open' : ''}`} />
              </button>
              {isOpen && !collapsed && (
                <ul>
                  {s.items.map((i) => (
                    <li key={i.href + i.en}>
                      <Link href={i.href} onClick={onNavigate} aria-current={i.href === best ? 'page' : undefined}>{i[lang]}{i.n > 0 && <span className="c-count">{i.n > 99 ? '99+' : i.n}</span>}</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}

function Notifications({ items, t }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const total = items.reduce((a, i) => a + i.n, 0);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="c-pop" ref={box}>
      <button type="button" className="c-iconbtn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`${t.notif} (${total})`}>
        <Icon name="bell" size={19} />
        {total > 0 && <span className="c-dot">{total > 99 ? '99+' : total}</span>}
      </button>
      {open && (
        <div className="c-menu c-notifs" role="menu">
          <p className="c-menu-title">{t.notif}</p>
          {items.filter((i) => i.n > 0).length === 0 ? <p className="c-empty">{t.nothing}</p> : items.filter((i) => i.n > 0).map((i) => (
            <Link key={i.href + i.label} href={i.href} className={`c-notif ${i.tone ?? ''}`} onClick={() => setOpen(false)} role="menuitem">
              <span className="c-notif-n">{i.n}</span><span>{i.label}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function UserMenu({ user, t, lang, switchTo }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const initials = (user.name || user.email || 'E').split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  async function signOut() {
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    await sb.auth.signOut({ scope: 'local' });
    router.replace('/connexion');
  }
  return (
    <div className="c-pop" ref={box}>
      <button type="button" className="c-user" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="c-avatar">{initials}</span>
        <span className="c-user-name">{user.name || user.email}</span>
        <Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="c-menu" role="menu">
          <p className="c-menu-title">{user.name || user.email}<small>{user.email}</small><small>{user.roles}</small></p>
          {switchTo && <Link href={switchTo.href} role="menuitem" onClick={() => setOpen(false)}><Icon name={switchTo.icon ?? 'store'} size={16} /> {switchTo[lang] ?? t.seller}</Link>}
          <button type="button" role="menuitem" onClick={signOut}><Icon name="logout" size={16} /> {t.out}</button>
        </div>
      )}
    </div>
  );
}

// Rafraîchit les compteurs quand une donnée surveillée change (temps réel Supabase, avec les droits de la personne)
const ADMIN_LIVE = ['support_tickets', 'payments', 'disputes', 'orders', 'stores', 'refunds', 'withdrawal_requests', 'payment_attempts', 'ad_campaigns', 'seller_applications', 'live_reports', 'live_withdrawals', 'live_streams', 'notifications'];
function LiveCounts({ tables, channel }) {
  const router = useRouter();
  const key = tables.join(',');
  useEffect(() => {
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => router.refresh(), 1500); };
    const ch = sb.channel(channel);
    key.split(',').forEach((table) => {
      ch.on('postgres_changes', { event: '*', schema: 'public', table }, refresh);
    });
    ch.subscribe();
    return () => { clearTimeout(timer); sb.removeChannel(ch); };
  }, [router, key, channel]);
  return null;
}

// Coque commune : console d'administration (par défaut) et espace vendeur (home, titre, recherche, lien, tables suivies)
export default function ConsoleShell({ menu, user, notifications, theme: theme0, lang: lang0, children, home = '/admin', subtitle,
  search = { action: '/admin/recherche' }, switchTo = { href: '/vendeur', icon: 'store' }, live = ADMIN_LIVE, channel = 'console-badges', langToggle = true }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [theme, setTheme] = useState(theme0);
  const [lang, setLang] = useState(lang0);
  const path = usePathname();
  const router = useRouter();
  const t = T[lang] ?? T.fr;
  useEffect(() => { try { setCollapsed(localStorage.getItem('console_collapsed') === '1'); } catch { /* stockage indisponible */ } }, []);
  useEffect(() => { setDrawer(false); }, [path]);
  const toggleCollapse = () => {
    if (window.matchMedia('(max-width: 900px)').matches) { setDrawer((d) => !d); return; }
    setCollapsed((c) => { try { localStorage.setItem('console_collapsed', c ? '0' : '1'); } catch { /* rien */ } return !c; });
  };
  const switchTheme = () => { const n = theme === 'dark' ? 'light' : 'dark'; setTheme(n); setCookie('console_theme', n); };
  // Les pages de la console sont rendues sur le serveur : on les recharge dans la nouvelle langue
  const switchLang = () => { const n = lang === 'fr' ? 'en' : 'fr'; setLang(n); setCookie('console_lang', n); router.refresh(); };
  return (
    <div className={`console${collapsed ? ' collapsed' : ''}${drawer ? ' drawer' : ''}`} data-theme={theme}>
      <LiveCounts tables={live} channel={channel} />
      <Sidebar menu={menu} lang={lang} t={t} collapsed={collapsed} onExpand={() => setCollapsed(false)} onNavigate={() => setDrawer(false)} home={home} subtitle={subtitle} />
      {drawer && <button type="button" className="c-scrim" aria-label={t.collapse} onClick={() => setDrawer(false)} />}
      <div className="c-main">
        <header className="c-top">
          <button type="button" className="c-iconbtn" onClick={toggleCollapse} aria-label={collapsed ? t.expand : t.collapse}><Icon name="menu" size={20} /></button>
          {search ? (
            <form action={search.action} className="c-search" role="search">
              <Icon name="search" size={17} />
              <input name="q" placeholder={search[lang] ?? t.search} aria-label={search[lang] ?? t.search} />
            </form>
          ) : <span className="c-search-gap" />}
          <div className="c-top-actions">
            {langToggle && <button type="button" className="c-chip" onClick={switchLang} aria-label={t.lang}>{lang === 'fr' ? 'EN' : 'FR'}</button>}
            <button type="button" className="c-iconbtn" onClick={switchTheme} aria-label={theme === 'dark' ? t.theme_light : t.theme_dark}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} />
            </button>
            <Notifications items={notifications} t={t} />
            <UserMenu user={user} t={t} lang={lang} switchTo={switchTo} />
          </div>
        </header>
        <main className="c-page">{children}</main>
      </div>
      <ChartTips />
      <TableCards />
    </div>
  );
}

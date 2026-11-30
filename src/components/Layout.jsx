import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext.jsx';
import { Icon } from './UI.jsx';
import ScrollToTop from './ScrollToTop.jsx';
import copy from '../content/ui/layout.js';

const TABS = [
    { to: '/', get label() { return copy.home; }, icon: 'home', end: true },
    { to: '/events', get label() { return copy.events; }, icon: 'grid' },
    { to: '/calendar', get label() { return copy.calendar; }, icon: 'cal' },
    { to: '/resources', get label() { return copy.resources; }, icon: 'book' },
    { to: '/settings', get label() { return copy.settings; }, icon: 'settings' },
];

function Wordmark() {
    return (
        <Link to="/" className="wordmark">{copy.tsa}<span className="mark">{copy.hub}</span>
        </Link>
    );
}

function Tabs() {
    return (
        <nav className="tabbar" aria-label={copy.main}>
            {TABS.map((t) => (
                <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? 'active' : '')}>
                    <span className="tab-ico">
                        <Icon name={t.icon} size={21} />
                    </span>
                    <span>{t.label}</span>
                </NavLink>
            ))}
        </nav>
    );
}

export default function Layout() {
    const { prefs } = useApp();
    const { pathname } = useLocation();
    const who = prefs?.name || copy.tsaHub;

    const hideMobileTabs = ['/settings-hidden'].some((r) => pathname === r || pathname.startsWith(r + '/'));

    return (
        <div className="shell">
            <ScrollToTop />

            <aside className="rail">
                <Wordmark />
                <Tabs />
            </aside>

            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                <main className="content">
                    <Outlet />
                </main>
            </div>

            {!hideMobileTabs && (
                <div className="mobile-tabs-holder">
                    <MobileTabs />
                </div>
            )}
        </div>
    );
}

function MobileTabs() {
    return (
        <div className="only-mobile">
            <Tabs />
        </div>
    );
}
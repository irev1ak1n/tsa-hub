import { isNativeApp, isExternalUrl, routeFromAppUrl } from './platform.js';
import { refreshNativePermission } from '../services/notificationService.js';
import { emitResume, emitSuspend } from '../utils/lifecycle.js';

// Native shell setup. Imported once from main.jsx; a no-op in the browser, so
// the web build never loads the Capacitor plugins.
export async function initNative() {
    if (!isNativeApp()) return;

    const root = document.documentElement;
    root.classList.add('native-app');

    const [{ App }, { Browser }, { StatusBar, Style }, { SplashScreen }, { Keyboard }] = await Promise.all([
        import('@capacitor/app'),
        import('@capacitor/browser'),
        import('@capacitor/status-bar'),
        import('@capacitor/splash-screen'),
        import('@capacitor/keyboard'),
    ]);

    // The splash screen only hides when told to, so a failure in any later step
    // must not leave the app stuck behind it.
    const hideSplash = () => requestAnimationFrame(() => {
        SplashScreen.hide({ fadeOutDuration: 200 }).catch(() => {});
    });

    try {
        setUpShell(root, { App, Browser, StatusBar, Style, Keyboard });
    } finally {
        hideSplash();
    }
}

function setUpShell(root, { App, Browser, StatusBar, Style, Keyboard }) {
    // iOS going to the background and coming back. The page's own visibility
    // events cover this too; lifecycle.js delivers each change only once.
    App.addListener('appStateChange', ({ isActive }) => (isActive ? emitResume() : emitSuspend()));

    // Status bar text follows the in-app theme: light text on dark, dark on light.
    const syncStatusBar = () => {
        const light = root.getAttribute('data-theme') === 'light';
        StatusBar.setStyle({ style: light ? Style.Light : Style.Dark }).catch(() => {});
    };
    syncStatusBar();
    new MutationObserver(syncStatusBar).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    // Links to other sites open in the in-app Safari sheet instead of replacing the app.
    document.addEventListener('click', (e) => {
        const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
        if (!a || e.defaultPrevented) return;
        const href = a.getAttribute('href');
        if (!href || !isExternalUrl(href)) return;
        e.preventDefault();
        Browser.open({ url: new URL(href, window.location.href).toString() }).catch(() => {});
    }, true);

    // Keep the focused field visible above the keyboard.
    Keyboard.addListener('keyboardDidShow', () => {
        const el = document.activeElement;
        if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
    });

    // Universal links / custom-scheme opens navigate inside the router.
    App.addListener('appUrlOpen', ({ url }) => {
        const route = routeFromAppUrl(url);
        if (!route) return;
        window.history.pushState({}, '', route);
        window.dispatchEvent(new PopStateEvent('popstate'));
    });

    refreshNativePermission();
}

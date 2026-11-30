import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import AdminApp from './AdminApp.jsx';
import { createSupabaseBackend } from './backend/supabaseBackend.js';
import './admin.css';

async function start() {
    let backend = null;
    // Demo mode exists only while developing. The check is on a build constant,
    // so the demo code is not part of the published admin page at all.
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')) {
        const [{ createMemoryBackend }, { supabase }] = await Promise.all([
            import('./backend/memoryBackend.js'),
            import('../services/supabase.js'),
        ]);
        const { data } = await supabase.from('events').select('*').order('division').order('name');
        backend = createMemoryBackend({ events: data || [] });
    }
    backend ||= createSupabaseBackend();
    ReactDOM.createRoot(document.getElementById('admin-root')).render(
        <BrowserRouter>
            <AdminApp backend={backend} />
        </BrowserRouter>,
    );
}

start();

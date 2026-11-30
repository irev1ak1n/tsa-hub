import { useCallback, useEffect, useState } from 'react';
import { friendlyError } from '../errors.js';

export default function MediaLibrary({ backend }) {
    const [files, setFiles] = useState(null);
    const [error, setError] = useState('');
    const refresh = useCallback(() => backend.listMedia().then(setFiles).catch((e) => setError(friendlyError(e))), [backend]);
    useEffect(() => { refresh(); }, [refresh]);

    async function upload(list) {
        setError('');
        for (const file of list) {
            try { await backend.uploadMedia(file); } catch (err) { setError(friendlyError(err)); }
        }
        refresh();
    }

    return (
        <div className="a-pane">
            <header className="a-dochead">
                <div>
                    <h2>Picture library</h2>
                    <p className="a-help">PNG, JPEG, WebP or GIF, up to 5 MB. Anyone with a picture’s address can view it, so upload only public pictures, and no photos of students without permission. A changed picture gets a new address.</p>
                </div>
                <label className="a-button">Upload pictures
                    <input type="file" hidden multiple accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { upload([...e.target.files]); e.target.value = ''; }} />
                </label>
            </header>
            {error && <p className="a-error" role="alert">{error}</p>}
            {files?.length === 0 && <p>No pictures uploaded yet.</p>}
            <div className="a-library a-library-page">
                {files?.map((f) => (
                    <figure key={f.name}>
                        <img src={f.preview || f.url} alt="" />
                        <figcaption>{f.name}</figcaption>
                        <button type="button" onClick={async () => {
                            if (!window.confirm('Delete this picture? Any section or old version that still uses it will lose it, including on phones that have not updated.')) return;
                            try { await backend.removeMedia(f.name); refresh(); } catch (err) { setError(friendlyError(err)); }
                        }}>Delete</button>
                    </figure>
                ))}
            </div>
        </div>
    );
}

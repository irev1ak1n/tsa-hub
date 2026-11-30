import { useState } from 'react';
import { friendlyError } from '../errors.js';

// The only sign-in in the project, for the administrator. There is no way to
// create an account here: it is made by hand in the Supabase dashboard.
export default function SignIn({ backend, auth, onChange, initialError }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [code, setCode] = useState('');
    const [enrollment, setEnrollment] = useState(null);
    const [error, setError] = useState(initialError || '');
    const [busy, setBusy] = useState(false);

    const run = async (work) => {
        setBusy(true);
        setError('');
        try { await work(); } catch (err) { setError(friendlyError(err)); }
        setBusy(false);
    };

    const codeForm = (factorId) => (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { onChange(await backend.verifyCode(factorId, code.trim())); setCode(''); }); }}>
            <label className="a-field"><span>6-digit code from your authenticator app</span><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} /></label>
            <button className="a-primary" disabled={busy || code.trim().length !== 6}>Verify</button>
        </form>
    );

    return (
        <main className="a-signin">
            <h1>TSA Hub content</h1>
            <p className="a-help">Administrator only. Students never need to sign in.</p>
            {error && <p className="a-error" role="alert">{error}</p>}
            {auth.step === 'sign-in' && (
                <form onSubmit={(e) => { e.preventDefault(); run(async () => { onChange(await backend.signIn(email.trim(), password)); setPassword(''); }); }}>
                    <label className="a-field"><span>Email</span><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
                    <label className="a-field"><span>Password</span><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
                    <button className="a-primary" disabled={busy}>Sign in</button>
                </form>
            )}
            {auth.step === 'code' && codeForm(auth.factorId)}
            {auth.step === 'enroll' && (!enrollment ? (
                <>
                    <p>Set up two-step sign-in. Editing is not possible without it.</p>
                    <button type="button" className="a-primary" disabled={busy} onClick={() => run(async () => setEnrollment(await backend.startEnrollment()))}>Set up authenticator app</button>
                </>
            ) : (
                <>
                    <p>Scan this with an authenticator app, then enter the code it shows. Keep the setup key somewhere safe.</p>
                    {enrollment.qr && <img className="a-qr" src={enrollment.qr} alt="QR code for the authenticator app" />}
                    <p>Setup key: <code>{enrollment.secret}</code></p>
                    {codeForm(enrollment.factorId)}
                </>
            ))}
            {auth.step === 'not-admin' && <p className="a-error">This account is not the content administrator.</p>}
            {auth.step !== 'sign-in' && <button type="button" onClick={() => run(async () => { await backend.signOut(); setEnrollment(null); onChange({ step: 'sign-in' }); })}>Use another account</button>}
        </main>
    );
}

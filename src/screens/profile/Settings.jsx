import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { Icon } from '../../components/UI.jsx';
import { submitFeedback } from '../../services/feedbackService.js';
import SubmitModal from '../../components/SubmitModal.jsx';
import ReportModal from '../../components/ReportModal.jsx';
import NotificationSettings from './NotificationSettings.jsx';
import copy from '../../content/ui/settings.js';

// One settings row. If `onClick` is passed the WHOLE row is clickable
// (button), not just the chevron. `onEdit`/plain rows are unchanged.
function Row({ icon, label, value, onEdit, soon, onClick }) {
    const content = (
        <>
            {icon && (
                <span className="set-ico">
                    <Icon name={icon} size={20} />
                </span>
            )}
            <span className="set-label">
                {label}
                {value && <span className="set-sub">{value}</span>}
            </span>
            {soon && <span className="set-soon">{copy.soon}</span>}
            {onEdit && (
                <button
                    className="link linkbtn pf-change"
                    onClick={(e) => { e.stopPropagation(); onEdit(); }}
                >{copy.change}</button>
            )}
            {(onClick || onEdit) && <Icon name="chevron-right" size={18} />}
        </>
    );

    if (onClick && !onEdit) {
        return (
            <button type="button" className="set-row" onClick={onClick}>
                {content}
            </button>
        );
    }
    return <div className="set-row">{content}</div>;
}

export default function Settings() {
    const navigate = useNavigate();
    const { theme, toggleTheme } = useApp();
    const [modal, setModal] = useState(null); // 'feedback' | 'report' | null

    const dark = theme !== 'light';

    return (
        <>
            <div className="section">
                <div className="rs-eyebrow">{copy.systemStyle}</div>
                <h1 className="cal-h1">{copy.settings}</h1>
            </div>

            {/* Appearance */}
            <div className="set-card">
                <div className="set-card-title">{copy.appearance}</div>
                <div className="set-row set-toggle-row">
                    <span className="set-label">
                        <span className="set-uplabel">{copy.theme}</span>
                        <span className="set-theme-value">{dark ? copy.darkMode : copy.lightMode}</span>
                    </span>
                    <button
                        type="button"
                        className={`set-theme-switch ${dark ? 'is-dark' : 'is-light'}`}
                        role="switch"
                        aria-checked={dark}
                        aria-label={copy.toggleTheme}
                        onClick={toggleTheme}
                    >
                        <span className="set-theme-knob"><Icon name="spark" size={13} /></span>
                    </button>
                </div>
            </div>

            <NotificationSettings />

            {/* Support */}
            <div className="set-card">
                <div className="set-card-title">{copy.support}</div>
                <Row icon="help" label={copy.helpCenter} onClick={() => navigate('/help')} />
                <Row icon="chat" label={copy.sendFeedback} onClick={() => setModal('feedback')} />
                <Row icon="info" label={copy.reportIncorrectInformation} onClick={() => setModal('report')} />
            </div>

            {/* About */}
            <div className="set-card">
                <div className="set-card-title">{copy.about}</div>
                <Row icon="shield" label={copy.privacyPolicy} onClick={() => navigate('/privacy')} />
                <Row icon="file-text" label={copy.termsAndPolicies} onClick={() => navigate('/terms')} />
            </div>

            <p className="small muted set-version">{copy.tsaHubV010}</p>

            {modal === 'feedback' && (
                <SubmitModal
                    title={copy.sendFeedback}
                    hint={copy.foundAnIssueOrHave}
                    placeholder={copy.typeYourFeedback}
                    doneText={copy.thanksYourFeedbackWasSent}
                    onSubmit={submitFeedback}
                    onClose={() => setModal(null)}
                />
            )}

            {modal === 'report' && <ReportModal onClose={() => setModal(null)} />}
        </>
    );
}
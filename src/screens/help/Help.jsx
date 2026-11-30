import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon } from '../../components/UI.jsx';
import { QUICK_HELP, POPULAR_TOPICS, listedArticles, searchHelp } from '../../data/helpContent.js';
import ReportModal from '../../components/ReportModal.jsx';
import SubmitModal from '../../components/SubmitModal.jsx';
import { submitFeedback } from '../../services/feedbackService.js';
import { BackLink } from '../resources/resourcesShared.jsx';
import useEntryState from '../../hooks/useEntryState.js';
import copy from '../../content/ui/help.js';

function HelpRow({ icon, title, subtitle, onClick }) {
    return (
        <button type="button" className="rs-row help-row" onClick={onClick}>
            <span className="rs-ico"><Icon name={icon} size={20} /></span>
            <span className="rs-text">
                <span className="rs-title">{title}</span>
                {subtitle && <span className="rs-desc">{subtitle}</span>}
            </span>
            <Icon name="chevron-right" size={18} />
        </button>
    );
}

export default function Help() {
    const navigate = useNavigate();
    const [query, setQuery] = useEntryState('query', '');
    const [modal, setModal] = useState(null); // 'report' | 'feedback' | null

    // A single dispatcher used by both the normal sections and search
    // results, so a topic behaves identically whichever way it was found.
    function openItem(item) {
        if (item.modal) setModal(item.modal);
        else if (item.article) navigate(`/help/article/${item.article}`);
        else if (item.to) navigate(item.to);
    }

    const q = query.trim();
    const results = q ? searchHelp(q) : [];
    const articles = listedArticles();

    return (
        <>
            <BackLink to="/settings" label={copy.back} />

            <div className="section">
                <div className="rs-eyebrow">{copy.support}</div>
                <h1 className="rs-h1">{copy.helpCenter}</h1>
                <p className="rs-sub">{copy.findAnswersReportIssuesAnd}</p>
            </div>

            <div className="rs-search">
                <Icon name="search" size={18} />
                <input
                    className="rs-search-input"
                    placeholder={copy.searchHelpTopics}
                    value={query}
                    maxLength={200}
                    onChange={(e) => setQuery(e.target.value)}
                    aria-label={copy.searchHelpTopics}
                />
                {q && (
                    <button type="button" className="rs-search-clear" onClick={() => setQuery('')} aria-label={copy.clearSearch}>
                        <Icon name="x" size={16} />
                    </button>
                )}
            </div>

            {q ? (
                <>
                    <div className="rs-group-label">{copy.searchResults}</div>
                    {results.length > 0 ? (
                        <div className="rs-card">
                            {results.map((r) => (
                                <HelpRow key={r.id} icon={r.icon} title={r.title} subtitle={r.subtitle} onClick={() => openItem(r)} />
                            ))}
                        </div>
                    ) : (
                        <div className="help-search-empty">
                            <p>{copy.noHelpTopicsFound}</p>
                            <div className="help-search-empty-actions">
                                <button type="button" className="btn ghost small" onClick={() => setQuery('')}>{copy.tryADifferentSearch}</button>
                            </div>
                        </div>
                    )}
                </>
            ) : (
                <>
                    <div className="rs-group-label">{copy.quickHelp}</div>
                    <div className="rs-card">
                        {QUICK_HELP.map((item) => (
                            <HelpRow key={item.id} icon={item.icon} title={item.title} subtitle={item.subtitle} onClick={() => openItem(item)} />
                        ))}
                    </div>

                    <div className="rs-group-label">{copy.popularTopics}</div>
                    <div className="rs-card">
                        {POPULAR_TOPICS.map((item) => (
                            <HelpRow key={item.id} icon={item.icon} title={item.title} subtitle={item.subtitle} onClick={() => openItem(item)} />
                        ))}
                    </div>

                    <div className="rs-group-label">{copy.helpArticles}</div>
                    <div className="rs-card">
                        {articles.map((a) => (
                            <HelpRow
                                key={a.id}
                                icon="help"
                                title={a.title}
                                subtitle={a.subtitle}
                                onClick={() => navigate(`/help/article/${a.id}`)}
                            />
                        ))}
                    </div>
                </>
            )}

            {modal === 'report' && <ReportModal onClose={() => setModal(null)} />}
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
        </>
    );
}

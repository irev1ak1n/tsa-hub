import { Link } from 'react-router-dom';
import { BackLink } from '../resources/resourcesShared.jsx';
import { Icon } from '../../components/UI.jsx';
import { CONFERENCE_2026_HEADER as H, CONFERENCE_2026_TOPICS as TOPICS } from '../../data/conference2026.js';
import copy from '../../content/ui/conference2026-landing.js';

// 2026 landing page: header + eight topic rows (Competition-Eligibility style).
export default function Conference2026Landing() {
    return (
        <div className="aw-page">
            <BackLink to="/resources" label={copy.back} />

            <div className="section">
                <div className="rs-eyebrow">{H.eyebrow}</div>
                <h1>{H.title}</h1>
                <p className="cf26-meta">
                    {H.dateLabel}<br />
                    {H.venue}<br />
                    {H.location}
                </p>
            </div>

            <div className="rs-card">
                {TOPICS.map((t) => (
                    <Link key={t.id} to={`/resources/national-conference/2026/${t.id}`} className="rs-row">
                        <span className="rs-ico"><Icon name={t.icon} size={20} /></span>
                        <span className="rs-text">
                            <span className="rs-title">{t.title}</span>
                            <span className="rs-desc">{t.desc}</span>
                        </span>
                        <Icon name="chevron-right" size={18} />
                    </Link>
                ))}
            </div>

            <div className="rs-group-label">{copy.officialProgram}</div>
            <div className="rs-card">
                <a
                    className="rs-row"
                    href="https://tsaweb.org/docs/default-source/national-conferences/2026/2026-conference-program.pdf"
                    target="_blank"
                    rel="noreferrer"
                >
                    <span className="rs-ico"><Icon name="file-text" size={20} /></span>
                    <span className="rs-text">
                        <span className="rs-title">{copy.n2026ConferenceProgramPdf}</span>
                        <span className="rs-desc">{copy.officialFullConferenceProgramFrom}</span>
                    </span>
                    <Icon name="chevron-right" size={18} />
                </a>
            </div>
        </div>
    );
}
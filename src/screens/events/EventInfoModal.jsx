import { Link, useNavigate } from 'react-router-dom';
import { EVENTS } from '../../data/events.js';
import { COMPETITION_REQUIREMENTS } from '../../data/competitionRequirements.js';
import { EVENT_THEMES, hasFullDetails } from '../../data/eventThemes.js';
import { getRelatedEvents } from '../../data/eventDetailAdapter.js';
import { Icon } from '../../components/UI.jsx';
import copy from '../../content/ui/event-info-modal.js';
import { fill } from '../../content/fill.js';

const CAREER_LABELS = {
    get software() { return copy.softwareAppDevelopment; },
    get 'data-science'() { return copy.aiDataAnalytics; },
    get cybersecurity() { return copy.cybersecurityIt; },
    get robotics() { return copy.roboticsAutomation; },
    get aerospace() { return copy.aerospaceAviation; },
    get 'mechanical-eng'() { return copy.mechanicalElectricalEngineering; },
    get 'civil-eng'() { return copy.civilEngineeringArchitecture; },
    get manufacturing() { return copy.manufacturingProductDesign; },
    get transportation() { return copy.transportationAutomotive; },
    get 'game-dev'() { return copy.gameDevelopmentInteractiveMedia; },
    get design() { return copy.webGraphicDesign; },
    get 'media-film'() { return copy.filmVideoAudioProduction; },
    get fashion() { return copy.fashionApparelDesign; },
    get marketing() { return copy.marketingAdvertising; },
    get business() { return copy.businessLeadership; },
    get education() { return copy.educationCommunications; },
    get medicine() { return copy.medicineHealthcare; },
    get biotech() { return copy.biotechnologyLifeSciences; },
    get 'research-science'() { return copy.scienceResearch; },
    get government() { return copy.governmentPublicSafety; },
    get ai() { return copy.aiDataAnalytics; },
    get 'electrical-eng'() { return copy.mechanicalElectricalEngineering; },
    get architecture() { return copy.civilEngineeringArchitecture; },
    get 'web-dev'() { return copy.webGraphicDesign; },
    get 'product-design'() { return copy.manufacturingProductDesign; },
};

function fmtSize(ts) {
    if (ts == null) return null;
    const n = Number(ts);
    if (Number.isFinite(n) && String(ts).indexOf('-') === -1) return String(Math.round(n));
    return String(ts);
}

function teamSizeText(el) {
    if (!el) return 'Varies';
    const ts = fmtSize(el.teamSize);
    if (el.individualOk && (ts == null || ts === '1')) {
        return ts && ts !== '1' ? fill(copy.soloOrUpTo0, [ts]) : 'Individual';
    }
    if (ts && el.individualOk) return `${ts} (or solo)`;
    if (ts === '1') return 'Individual';
    if (ts) return fill(copy.teamOf0, [ts]);
    if (el.individualOk) return copy.teamOrSolo;
    return copy.teamEvent;
}

function normName(s) {
    return (s || '').replace(/\*+$/, '').trim().toLowerCase();
}

function preconferenceText(eventName, division) {
    const page = COMPETITION_REQUIREMENTS.find((r) => r.id === 'preconference-submissions');
    if (!page || !page.tables) return 'None';
    const wantHeading = division === 'HS' ? copy.highSchool : copy.middleSchool;
    const table = page.tables.find((t) => t.heading === wantHeading);
    if (!table) return 'None';
    const target = normName(eventName);
    const row = table.rows.find((r) => normName(r[0]) === target);
    if (!row) return 'None';
    const pdf = (row[1] || '').trim();
    const pdfCount = (row[2] || '').trim();
    const url = (row[3] || '').trim();
    const urlCount = (row[4] || '').trim();
    const bits = [];
    if (pdf) {
        const label = pdf.replace(/\s+/g, ' ');
        bits.push(pdfCount && Number(pdfCount) > 1 ? `${label} (${pdfCount} PDFs)` : `${label} (PDF)`);
    }
    if (url) {
        const label = url.replace(/\s+/g, ' ');
        bits.push(urlCount && Number(urlCount) > 1 ? `${label} (${urlCount} links)` : `${label} (link)`);
    }
    return bits.length ? bits.join(' + ') : 'None';
}

function needsStateAdvisorApproval(eventName, division) {
    const page = COMPETITION_REQUIREMENTS.find((r) => r.id === 'state-advisor-approval-events');
    if (!page || !page.tables) return false;
    const wantHeading = division === 'HS' ? copy.highSchool : copy.middleSchool;
    const table = page.tables.find((t) => t.heading === wantHeading);
    if (!table) return false;
    const target = normName(eventName);
    return table.rows.some((r) => normName(r[0]) === target);
}

// Find theme entries for an event. Returns array of 1 or 2 entries.
// If the event exists in both divisions (same name), returns both.
// Otherwise returns just the one matching the event's own id.
function getThemesForEvent(event) {
    const own = EVENT_THEMES[event.id];

    // Look for counterpart in the other division with matching name
    const otherDiv = event.division === 'HS' ? 'MS' : 'HS';
    const counterpart = Object.values(EVENT_THEMES).find(
        (t) => t.division === otherDiv &&
            t.name.toLowerCase().replace(/\s*design$/, '').replace(/\s*\(.*\)/, '').trim() ===
            (own?.name || event.name).toLowerCase().replace(/\s*design$/, '').replace(/\s*\(.*\)/, '').trim()
    );

    const results = [];
    if (own) results.push({ ...own, _id: event.id });
    if (counterpart) {
        // Find its id
        const cpId = Object.entries(EVENT_THEMES).find(([, v]) => v === counterpart)?.[0];
        if (cpId) results.push({ ...counterpart, _id: cpId });
    }

    // Sort so current division is first
    results.sort((a, b) => {
        if (a.division === event.division) return -1;
        if (b.division === event.division) return 1;
        return 0;
    });

    return results;
}

// Single theme block with optional "Access full details" button
function ThemeBlock({ theme, onOpenPage }) {
    const noTheme = theme.status === 'no-theme';
    const showAccessBtn = hasFullDetails(theme._id);

    const headline = theme.theme || null;
    const blurb = theme.description || theme.topic || theme.problemStatement || theme.challenge || null;
    const short = blurb && blurb.length > 200 ? blurb.slice(0, 197) + '…' : blurb;

    return (
        <div className="eth-theme-block">
            {noTheme ? (
                <p className="eth-theme-no-theme">{copy.noThemeOrProblemHas}</p>
            ) : (
                <>
                    {headline && <div className="eth-modal-headline">{headline}</div>}
                    {short && <p className="rec-modal-desc">{short}</p>}
                    {showAccessBtn && (
                        <button type="button" className="eth-access-btn" onClick={() => onOpenPage(theme._id)}>
                            <Icon name="file-text" size={15} />
                            <span>{copy.accessFullDetails}</span>
                            <Icon name="chevron-right" size={15} />
                        </button>
                    )}
                </>
            )}
        </div>
    );
}

export default function EventInfoModal({ event, onClose }) {
    const navigate = useNavigate();
    if (!event) return null;

    const el = event.eligibility;
    const overview = event.overview || null;
    const themes = getThemesForEvent(event);
    const multiDiv = themes.length > 1;

    const relatedCareers = Object.entries(event.careers || {})
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => CAREER_LABELS[k] || k)
        .filter((v, i, arr) => arr.indexOf(v) === i);

    const related = getRelatedEvents(event, EVENTS);

    function openThemePage(id) {
        onClose();
        navigate(`/resources/events/${id}`);
    }

    return (
        <div className="rec-modal-backdrop" onClick={onClose}>
            <div className="rec-modal" onClick={(e) => e.stopPropagation()}>
                <div className="rec-modal-head">
                    <h3 className="rec-modal-title">{event.name}</h3>
                    <button className="rec-modal-close" onClick={onClose} aria-label={copy.close}>×</button>
                </div>
                <div className="rec-modal-body">

                    {/* Description */}
                    {overview && (
                        <div className="rec-modal-section" style={{ marginTop: 0 }}>
                            <div className="rec-modal-section-title">{copy.description}</div>
                            <p className="rec-modal-desc" style={{ margin: 0 }}>{overview}</p>
                        </div>
                    )}

                    {/* Theme & Problem — one or two divisions */}
                    {themes.length > 0 && (
                        <div className="rec-modal-section">
                            <div className="rec-modal-section-title">{copy.themeProblem}</div>
                            <div>
                                {themes.map((theme) => (
                                    <div key={theme._id} className="eth-theme-block">
                                        {multiDiv && (
                                            <div className="eth-div-label">{theme.division === 'HS' ? copy.highSchool : copy.middleSchool}</div>
                                        )}
                                        <ThemeBlock theme={theme} onOpenPage={openThemePage} />
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Facts */}
                    <div className="rec-fact">
                        <span className="rec-fact-label">{copy.teamSize}</span>
                        <span className="rec-fact-value">{teamSizeText(el)}</span>
                    </div>
                    <div className="rec-fact">
                        <span className="rec-fact-label">{copy.preconferenceSubmission}</span>
                        <span className="rec-fact-value">{preconferenceText(event.name, event.division)}</span>
                    </div>
                    <div className="rec-fact">
                        <span className="rec-fact-label">{copy.stateAdvisorApproval}</span>
                        <span className="rec-fact-value">{needsStateAdvisorApproval(event.name, event.division) ? copy.yes : copy.no}</span>
                    </div>

                    {/* Related Careers */}
                    {relatedCareers.length > 0 && (
                        <div className="rec-modal-section">
                            <div className="rec-modal-section-title">{copy.relatedCareers}</div>
                            <div className="rec-tags">
                                {relatedCareers.map((c) => <span className="rec-tag" key={c}>{c}</span>)}
                            </div>
                        </div>
                    )}

                    {/* Related Events */}
                    {related.length > 0 && (
                        <div className="rec-modal-section">
                            <div className="rec-modal-section-title">{copy.relatedEvents}</div>
                            <div className="rec-tags">
                                {related.map((r) => (
                                    <Link to={`/resources/events/${r.id}`} className="rec-tag rec-tag-link" key={r.id} onClick={onClose}>{r.name}</Link>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
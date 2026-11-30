import { useLayoutEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { Icon } from '../../components/UI.jsx';
import { getStateTsa, STATE_DIRECTORY_URL } from '../../data/stateTsa.js';
import { COMPETITION_RULES } from '../../data/competitionRules.js';
import { COMPETITION_REQUIREMENTS } from '../../data/competitionRequirements.js';
import { ABOUT_TSA } from '../../data/aboutTsa.js';
import { NATIONAL_CONFERENCE } from '../../data/nationalConference.js';
import { PROGRAMS } from '../../data/programs.js';
import { Row, StateLinkRow, ContactModal, StatePicker, LEADERSHIP_ROLES } from './resourcesShared.jsx';
import { NATIONAL_TSA, LEADERSHIP_NAV } from './resourceSearch.jsx';
import storeIcon from '../../assets/img/store.png';
import copy from '../../content/ui/resources.js';
import { LINKS } from '../../data/links.js';


// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

// National Conference section: a normal link row + an accordion (Conference
// Essentials) whose children reveal nested topic rows. Data-driven from
// NATIONAL_CONFERENCE.items.
function NationalConferenceSection() {
    // Persist which dropdown is open across navigation (and tab reloads), so it
    // stays open when the user returns from a topic page until they close it.
    const [openId, setOpenId] = useState(() => {
        try {
            return sessionStorage.getItem('rs-conf-open') || null;
        } catch {
            return null;
        }
    });

    const toggle = (id) => {
        setOpenId((cur) => {
            const next = cur === id ? null : id;
            try {
                if (next) sessionStorage.setItem('rs-conf-open', next);
                else sessionStorage.removeItem('rs-conf-open');
            } catch {
                // ignore storage errors
            }
            return next;
        });
    };

    return (
        <>
            <div className="rs-group-label">{NATIONAL_CONFERENCE.title}</div>
            <div className="rs-card">
                {NATIONAL_CONFERENCE.items.map((item) => {
                    if (item.type === 'link') {
                        return (
                            <Link key={item.id} to={item.route} className="rs-row">
                                <span className="rs-ico"><Icon name={item.icon} size={20} /></span>
                                <span className="rs-text">
                                    <span className="rs-title">{item.title}</span>
                                </span>
                                <Icon name="chevron-right" size={18} />
                            </Link>
                        );
                    }

                    // dropdown / accordion
                    const isOpen = openId === item.id;
                    const panelId = `acc-panel-${item.id}`;
                    return (
                        <div key={item.id}>
                            <button
                                type="button"
                                className="rs-acc-btn"
                                aria-expanded={isOpen}
                                aria-controls={panelId}
                                onClick={() => toggle(item.id)}
                            >
                                <span className="rs-ico"><Icon name={item.icon} size={20} /></span>
                                <span className="rs-text">
                                    <span className="rs-title">{item.title}</span>
                                </span>
                                <span className="rs-acc-chevron"><Icon name="chevron-right" size={18} /></span>
                            </button>

                            <div id={panelId} className={`rs-acc-panel${isOpen ? ' is-open' : ''}`} role="region">
                                <div className="rs-acc-inner">
                                    {item.children.map((child) => (
                                        <Link key={child.id} to={child.route} className="rs-subrow">
                                            <span className="rs-sub-ico"><Icon name="file-text" size={17} /></span>
                                            <span className="rs-sub-title">{child.title}</span>
                                            {child.status && <span className="rs-status-badge">{child.status}</span>}
                                            <Icon name="chevron-right" size={16} />
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
        </>
    );
}

export default function Resources() {
    const { prefs, setStatePref } = useApp();
    const state = prefs?.state;
    const stateInfo = getStateTsa(state);

    const [showPicker, setShowPicker] = useState(false);
    const [contact, setContact] = useState(null); // { title, contact }

    // An explicit navigation target (e.g. /resources#your-state, used by
    // Coach's "View [State] TSA Information" action) must jump straight to
    // that section instead of landing at the top of the page — the global
    // ScrollToTop (Layout.jsx) already skips its own reset whenever the URL
    // has a hash, specifically so this can own that case.
    useLayoutEffect(() => {
        if (!window.location.hash) return;
        const id = window.location.hash.slice(1);
        const scrollToTarget = () => document.getElementById(id)?.scrollIntoView({ block: 'center' });
        scrollToTarget();
        // A second pass after paint settles (fonts/icons can shift layout
        // slightly right after the initial synchronous scroll) so the
        // section reliably lands on-screen instead of just below the fold.
        requestAnimationFrame(scrollToTarget);
    }, []);

    const openContact = (title, c) => setContact({ title, contact: c });

    // State section: plain links (website + socials) shown under "Your State".
    // Advisor and officer-team links live on their dedicated leadership pages.
    const stateSocials = (stateInfo?.links || []).filter((l) => !LEADERSHIP_ROLES.has(l.role));

    const rules = COMPETITION_RULES;

    return (
        <>
            <div className="section">
                <div className="rs-eyebrow">{copy.tsaGuide}</div>
                <h1 className="rs-h1">{copy.resources}</h1>
                <p className="rs-sub">{copy.getQuickAnswersUnderstandThe}</p>
            </div>

            {/* SEARCH (opens the dedicated search page) ----------------------- */}
            <Link to="/resources/search" className="rs-search rs-search-trigger" aria-label={copy.searchResources}>
                <Icon name="search" size={18} />
                <span className="rs-search-placeholder">{copy.search}</span>
            </Link>

            {/* ABOUT TSA ------------------------------------------------------ */}
            <div className="rs-group-label">{copy.aboutTsa}</div>
            <div className="rs-card">
                {ABOUT_TSA.map((p) => (
                    <Link key={p.id} to={`/resources/about/${p.id}`} className="rs-row">
                        <span className="rs-ico"><Icon name={p.icon} size={20} /></span>
                        <span className="rs-text">
                            <span className="rs-title">{p.title}</span>
                        </span>
                        <Icon name="chevron-right" size={18} />
                    </Link>
                ))}
            </div>

            {/* EVENTS ----------------------------------------------------------- */}
            <div className="rs-group-label">{copy.events}</div>
            <div className="rs-card">
                <Link to="/resources/events/themes" className="rs-row">
                    <span className="rs-ico"><Icon name="file-text" size={20} /></span>
                    <span className="rs-text">
                        <span className="rs-title">{copy.eventGuide}</span>
                    </span>
                    <Icon name="chevron-right" size={18} />
                </Link>
            </div>

            {/* NATIONAL CONFERENCE -------------------------------------------- */}
            <NationalConferenceSection />

            {/* COMPETITION RULES & PREPARATION -------------------------------- */}
            <div className="rs-group-label">{copy.competitionRulesPreparation}</div>
            <div className="rs-card">
                {rules.map((cat) => (
                    <Link key={cat.id} to={`/resources/competition-rules/${cat.id}`} className="rs-row">
                        <span className="rs-ico"><Icon name={cat.icon} size={20} /></span>
                        <span className="rs-text">
                            <span className="rs-title">{cat.title}</span>
                        </span>
                        <Icon name="chevron-right" size={18} />
                    </Link>
                ))}
            </div>

            {/* COMPETITION REQUIREMENTS & UPDATES ----------------------------- */}
            <div className="rs-group-label">{copy.competitionRequirementsUpdates}</div>
            <div className="rs-card">
                {COMPETITION_REQUIREMENTS.map((item) => (
                    <Link key={item.id} to={`/resources/competition-requirements/${item.id}`} className="rs-row">
                        <span className="rs-ico"><Icon name={item.icon} size={20} /></span>
                        <span className="rs-text">
                            <span className="rs-title">{item.title}</span>
                        </span>
                        <Icon name="chevron-right" size={18} />
                    </Link>
                ))}
            </div>

            {/* PROGRAMS & INITIATIVES ----------------------------------------- */}
            <div className="rs-group-label">{copy.programsInitiatives}</div>
            <div className="rs-card">
                {PROGRAMS.map((p) => (
                    <Link key={p.id} to={`/resources/programs/${p.id}`} className="rs-row">
                        <span className="rs-ico"><Icon name={p.icon} size={20} /></span>
                        <span className="rs-text">
                            <span className="rs-title">{p.title}</span>
                        </span>
                        <Icon name="chevron-right" size={18} />
                    </Link>
                ))}
            </div>

            {/* YOUR STATE ---------------------------------------------------- */}
            <div id="your-state" className="rs-group-label">{state ? (stateInfo?.name || `${state} TSA`) : copy.yourState}</div>
            <div className="rs-card">
                {!state ? (
                    <div className="rs-state-prompt">
                        <p className="rs-state-prompt-text">{copy.setYourStateToSee}</p>
                        <button type="button" className="rs-state-btn" onClick={() => setShowPicker(true)}>
                            <Icon name="globe" size={18} />{copy.setYourState}</button>
                    </div>
                ) : (
                    <>
                        {stateSocials.length > 0 ? (
                            stateSocials.map((link) => (
                                <StateLinkRow key={link.title} link={link} onOpenContact={openContact} />
                            ))
                        ) : (
                            <div className="rs-state-prompt">
                                <p className="rs-state-prompt-text">{copy.weDontHave}{state}{copy.resourcesYetInTheMeantime}</p>
                                <a className="rs-row" href={STATE_DIRECTORY_URL} target="_blank" rel="noreferrer">
                                    <span className="rs-ico"><Icon name="globe" size={20} /></span>
                                    <span className="rs-text"><span className="rs-title">{copy.stateDelegationsDirectory}</span></span>
                                    <Icon name="chevron-right" size={18} />
                                </a>
                            </div>
                        )}
                        <button type="button" className="rs-change-state" onClick={() => setShowPicker(true)}>{copy.changeState}</button>
                    </>
                )}
            </div>

            {/* NATIONAL TSA --------------------------------------------------- */}
            <div className="rs-group-label">{copy.nationalTsa}</div>
            <div className="rs-card">
                {NATIONAL_TSA.map((row) => (
                    <Row
                        key={row.title}
                        icon={row.icon}
                        img={row.img}
                        svg={row.svg}
                        iconColor={row.iconColor}
                        title={row.title}
                        desc={row.desc}
                        href={row.url}
                    />
                ))}
            </div>

            {/* TSA STORE ------------------------------------------------------ */}
            <div className="rs-group-label">{copy.tsaStore}</div>
            <div className="rs-card">
                <Row
                    img={storeIcon}
                    mono
                    title={copy.officialTsaStore}
                    desc={copy.shopOfficialTsaApparelCompetition}
                    href={LINKS.tsaStore}
                />
            </div>

            {/* LEADERSHIP & CONTACTS (two nav cards -> dedicated pages) ------- */}
            <div className="rs-group-label">{copy.leadershipContacts}</div>
            <div className="rs-card">
                {LEADERSHIP_NAV.map((item) => (
                    <Link key={item.to} to={item.to} className="rs-row">
                        <span className="rs-ico">
                            {item.img
                                ? <img src={item.img} alt="" width={20} height={20} className="rs-ico-img rs-ico-img--mono" />
                                : <Icon name={item.icon} size={20} />}
                        </span>
                        <span className="rs-text">
                            <span className="rs-title">{item.title}</span>
                            <span className="rs-desc">{item.desc}</span>
                        </span>
                        <Icon name="chevron-right" size={18} />
                    </Link>
                ))}
            </div>

            {showPicker && (
                <StatePicker
                    current={state}
                    onPick={(s) => { setStatePref(s); setShowPicker(false); }}
                    onClose={() => setShowPicker(false)}
                />
            )}
            {contact && (
                <ContactModal title={contact.title} contact={contact.contact} onClose={() => setContact(null)} />
            )}
        </>
    );
}
import { useState } from 'react';
import { useApp } from '../../context/AppContext.jsx';
import { getStateTsa } from '../../data/stateTsa.js';
import {
    Row,
    StateLinkRow,
    ContactModal,
    BackLink,
    NATIONAL_CONTACT,
    STATE_DIRECTORY_URL,
} from './resourcesShared.jsx';
import tsaLeadership from '../../assets/img/tsa-leadership.png';
import { LINKS } from '../../data/links.js';
import { slotImage } from '../../data/media.js';
import copy from '../../content/ui/leadership-support.js';

export default function LeadershipSupport() {
    const { prefs } = useApp();
    const state = prefs?.state;
    const stateInfo = getStateTsa(state);

    const [contactModal, setContactModal] = useState(null); // { title, contact } | null
    const openContact = (title, contact) => setContactModal({ title, contact });

    // Dynamic state advisor (from the user's state data), if available.
    const stateAdvisorLink = (stateInfo?.links || []).find((l) => l.role === 'advisor') || null;

    return (
        <>
            <BackLink />

            <div className="section">
                <h1>{copy.tsaLeadershipSupport}</h1>
                <p className="muted small" style={{ margin: 0 }}>{copy.connectWithStateAdvisorsNational}</p>
            </div>

            {/* Advisors & organization leadership */}
            <div className="rs-group-label">{copy.advisorsLeadership}</div>
            <div className="rs-card">
                {stateAdvisorLink && (
                    <StateLinkRow
                        link={{
                            ...stateAdvisorLink,
                            title: copy.stateAdvisor,
                            desc: copy.contactYourStateAdvisorFor,
                        }}
                        onOpenContact={openContact}
                    />
                )}
                <Row
                    icon="user"
                    title={copy.nationalTsaStaff}
                    desc={copy.meetTheTeamBehindTsas}
                    href={LINKS.nationalTsaStaff}
                />
                <Row
                    img={slotImage('leadershipSupport', tsaLeadership)}
                    mono
                    title={copy.boardOfDirectors}
                    desc={copy.learnAboutTheBoardThat}
                    href={LINKS.boardOfDirectors}
                />
            </div>

            {/* Directories & contact */}
            <div className="rs-group-label">{copy.directoriesContact}</div>
            <div className="rs-card">
                <Row
                    icon="globe"
                    iconColor="var(--ig-blue)"
                    title={copy.stateDelegations}
                    desc={copy.findOfficialTsaWebsitesAnd}
                    href={STATE_DIRECTORY_URL}
                />
                <Row
                    img={slotImage('leadershipSupport', tsaLeadership)}
                    mono
                    title={copy.contactNationalTsa}
                    desc={copy.reachTheNationalOfficeWith}
                    onClick={() => openContact(copy.contactNationalTsa, NATIONAL_CONTACT)}
                />
            </div>

            {contactModal && (
                <ContactModal
                    title={contactModal.title}
                    contact={contactModal.contact}
                    onClose={() => setContactModal(null)}
                />
            )}
        </>
    );
}
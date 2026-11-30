import { useApp } from '../../context/AppContext.jsx';
import { getStateTsa } from '../../data/stateTsa.js';
import { Row, StateLinkRow, BackLink } from './resourcesShared.jsx';
import copy from '../../content/ui/student-leadership.js';
import { LINKS } from '../../data/links.js';

export default function StudentLeadership() {
    const { prefs } = useApp();
    const state = prefs?.state;
    const stateInfo = getStateTsa(state);

    // Dynamic state officer team (from the user's state data), if available.
    const stateOfficerLink = (stateInfo?.links || []).find((l) => l.role === 'officer-team') || null;

    return (
        <>
            <BackLink />

            <div className="section">
                <h1>{copy.studentLeadership}</h1>
                <p className="muted small" style={{ margin: 0 }}>{copy.meetTheStateAndNational}</p>
            </div>

            <div className="rs-group-label">{copy.officerTeams}</div>
            <div className="rs-card">
                {stateOfficerLink && (
                    <StateLinkRow
                        link={{
                            ...stateOfficerLink,
                            title: copy.stateOfficerTeam,
                            desc: copy.meetYourStatesElectedStudent,
                        }}
                        onOpenContact={() => {}}
                    />
                )}
                <Row
                    icon="users"
                    title={copy.nationalOfficerTeam}
                    desc={copy.meetTsasElectedNationalStudent}
                    href={LINKS.nationalOfficersPage}
                />
            </div>
        </>
    );
}
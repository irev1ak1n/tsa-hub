import { BackLink } from '../resources/resourcesShared.jsx';
import { CALENDAR_EVENTS } from '../../data/tsaCalendar.js';
import { formatDate, formatDateRange } from '../../data/meta.js';
import copy from '../../content/ui/conference2027.js';

const whenLabel = (e) => (e.endDate && e.endDate !== e.startDate ? formatDateRange(e.startDate, e.endDate) : formatDate(e.startDate));

export default function Conference2027() {
    const conference = CALENDAR_EVENTS.find((e) => e.category === 'conference' && e.startDate.startsWith('2027'));
    const deadlines = CALENDAR_EVENTS.filter((e) => e.category === 'event' && e.startDate >= '2027-04-01' && e.startDate < '2027-06-23');

    return (
        <div className="aw-page">
            <BackLink to="/resources" label={copy.back} />

            <div className="section">
                <h1>{copy.n2027NationalTsaConference}</h1>
            </div>

            {conference ? (
                <>
                    <p className="cf26-meta">{whenLabel(conference)} &middot; {conference.location || copy.orlandoFl}</p>
                    <p className="aw-intro">{copy.nationalTsaListsTheseDates}</p>
                    <div className="section">
                        <div className="section-head"><h2>{copy.keyDates}</h2></div>
                        {deadlines.map((e) => (
                            <div className="rec-fact" key={e.id}>
                                <span className="rec-fact-label">{e.title}</span>
                                <span className="rec-fact-value">{whenLabel(e)}</span>
                            </div>
                        ))}
                    </div>
                </>
            ) : (
                <p className="aw-intro">{copy.wellAddTheFull2027}</p>
            )}
        </div>
    );
}

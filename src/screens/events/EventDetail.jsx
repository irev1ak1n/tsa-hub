import { Link, useParams } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { getEvent, teamSizeLabel } from '../../data/events.js';
import { Icon } from '../../components/UI.jsx';
import { DetailSkeleton, LoadError } from '../../components/Skeleton.jsx';
import copy from '../../content/ui/event-detail.js';

export default function EventDetail() {
    const { id } = useParams();
    const { myEvents, addEvent, removeEvent, eventsLoading, eventsError, reloadEvents } = useApp();
    const event = getEvent(id);

    if (eventsLoading) {
        return <DetailSkeleton label={copy.loadingEvent} />;
    }

    if (!event && eventsError) {
        return <LoadError message={copy.weCouldntLoadThisEvent} onRetry={reloadEvents} />;
    }

    if (!event) {
        return (
            <div className="card">
                <h2>{copy.eventNotFound}</h2>
                <p className="muted">{copy.thatEventIsntInThe}</p>
                <Link to="/events" className="btn navy">{copy.backToEvents}</Link>
            </div>
        );
    }

    const added = myEvents.includes(event.id);

    return (
        <>
            <div className="section">
                <div className="eyebrow">{event.category}</div>
                <h1>{event.name}</h1>
                <p className="muted small">
                    {event.division === 'HS' ? copy.highSchool : copy.middleSchool}{copy.divisionOfficialTsaCompetitiveEvent}</p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    {added ? (
                        <button className="btn navy" onClick={() => removeEvent(event.id)}>{copy.inMyEventsTapTo}</button>
                    ) : (
                        <button className="btn primary" onClick={() => addEvent(event.id)}>
                            <Icon name="plus" size={16} />{copy.addToMyEvents}</button>
                    )}
                </div>
            </div>

            {event.eligibility ? (
                <div className="section card">
                    <h3>{copy.eligibility}</h3>
                    <div className="kv" style={{ marginBottom: 12 }}>
                        <div className="cell">
                            <div className="k">{copy.teamSize}</div>
                            <div className="v">{teamSizeLabel(event) || copy.notStated}</div>
                        </div>
                        <div className="cell">
                            <div className="k">{copy.entriesPer}</div>
                            <div className="v" style={{ textTransform: 'capitalize' }}>{event.eligibility.per}</div>
                        </div>
                        <div className="cell">
                            <div className="k">{copy.individualEntry}</div>
                            <div className="v">{event.eligibility.individualOk ? copy.permitted : copy.notPermitted}</div>
                        </div>
                    </div>
                    <div className="coach-quote">
                        <div className="small" style={{ marginBottom: 4, fontWeight: 700 }}>{copy.officialChartWording}</div>
                        <span className="mono small">{event.eligibility.text}</span>
                    </div>
                    <p className="small muted" style={{ margin: '10px 0 0' }}>{copy.fromTheTsaCompetitiveEvents}</p>
                </div>
            ) : (
                <div className="notice">
                    <span aria-hidden="true">⚠</span>
                    <span>{copy.thisEventHasNoRow}</span>
                </div>
            )}

            <div className="notice">
                <span aria-hidden="true">⚠</span>
                <span>{copy.rulesDeliverablesRubricsAndDeadlines}</span>
            </div>

            <div className="section card">
                <h3>{copy.trackThisEvent}</h3>
                <p className="small muted" style={{ marginBottom: 0 }}>{copy.addItToYourEvents}</p>
            </div>
        </>
    );
}
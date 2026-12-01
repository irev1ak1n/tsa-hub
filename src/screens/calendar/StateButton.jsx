import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext.jsx';
import { Icon } from '../../components/UI.jsx';
import { STATE_ABBREVIATIONS } from '../../data/stateAbbreviations.js';
import copy from '../../content/ui/calendar.js';
import { fill } from '../../content/fill.js';

// Shows the state chosen in Resources and links to where it is chosen. It only
// reads the saved preference; picking a state stays in Resources.
export default function StateButton() {
    const { prefs } = useApp();
    const abbreviation = STATE_ABBREVIATIONS[prefs?.state];

    return (
        <Link
            to="/resources#your-state"
            className="cal-state-btn"
            aria-label={abbreviation ? fill(copy.yourStateIs, [abbreviation, prefs.state]) : undefined}
        >
            <Icon name="map-pin" size={18} />
            <span>{abbreviation || copy.chooseState}</span>
        </Link>
    );
}

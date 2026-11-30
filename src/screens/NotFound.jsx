import { Link } from 'react-router-dom';
import { Icon } from '../components/UI.jsx';
import copy from '../content/ui/not-found.js';

export default function NotFound() {
    return (
        <div className="nf-page">
            <div className="nf-code" aria-hidden="true">404</div>
            <h1 className="nf-title">{copy.pageNotFound}</h1>
            <p className="nf-text">{copy.thePageYoureLookingFor}</p>
            <div className="nf-actions">
                <Link to="/" className="btn primary">
                    <Icon name="home" size={18} />{copy.backToHome}</Link>
                <Link to="/events" className="btn ghost">
                    <Icon name="grid" size={18} />{copy.exploreEvents}</Link>
            </div>
        </div>
    );
}

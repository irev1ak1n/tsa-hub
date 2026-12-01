import { Component } from 'react';
import { recordCrash } from '../utils/safeMode.js';
import copy from '../content/ui/error-boundary.js';

// Last-resort screen so an unexpected render error shows a way out instead of
// a blank white page. Reuses the 404 page styling.
export default class ErrorBoundary extends Component {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error) {
        console.error('TSA Hub crashed while rendering:', error?.message);
        recordCrash();
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <div className="nf-page" role="alert">
                <h1 className="nf-title">{copy.somethingWentWrong}</h1>
                <p className="nf-text">{copy.tsaHubHitAnUnexpected}</p>
                <div className="nf-actions">
                    <button type="button" className="btn primary" onClick={() => window.location.assign('/')}>{copy.reloadTsaHub}</button>
                </div>
            </div>
        );
    }
}

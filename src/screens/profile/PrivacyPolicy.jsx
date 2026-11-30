import { BackLink } from '../resources/resourcesShared.jsx';
import RichText from '../../cms/RichText.jsx';
import doc from '../../content/legal/privacy.js';
import copy from '../../content/ui/legal-pages.js';

// The wording lives in src/content/legal/privacy.js and can be replaced by a
// published version. Keep it in step with what the code really does (see
// docs/PRIVACY_AUDIT.md) and the App Store answers in docs/APP_STORE.md.
export default function PrivacyPolicy() {
    return (
        <div className="doc-page">
            <BackLink to="/settings" label={copy.back} />

            <div className="section">
                <div className="rs-eyebrow">{doc.eyebrow}</div>
                <h1 className="doc-h1">{doc.title}</h1>
                <p className="doc-updated">{doc.updated}</p>
            </div>

            <div className="doc-body">
                <RichText source={doc.body} />
            </div>
        </div>
    );
}

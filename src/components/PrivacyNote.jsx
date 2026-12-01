import copy from '../content/ui/privacy-note.js';

// Shown above every free-text box that is sent off the device. The wording
// matches the age section of the Privacy Policy and the Terms.
export default function PrivacyNote() {
    return (
        <p className="fb-hint">{copy.dontIncludeNamesEmailAddresses}</p>
    );
}

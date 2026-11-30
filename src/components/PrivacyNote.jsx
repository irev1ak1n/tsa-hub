import copy from '../content/ui/privacy-note.js';

// Shown above every free-text box that is sent off the device. The wording
// matches the "Students and users under 13" section of the Privacy Policy.
export default function PrivacyNote() {
    return (
        <p className="fb-hint">{copy.dontIncludeNamesEmailAddresses}</p>
    );
}

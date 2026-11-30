import { BackLink } from './resourcesShared.jsx';
import { NATIONAL_OFFICERS } from '../../data/nationalOfficers.js';
import copy from '../../content/ui/national-officers.js';
import { fallbackTo, officerPhoto } from '../../cms/images.js';

// Same glob-by-filename pattern already used for these photos in
// ConferenceTopicPage.jsx — keyed by filename (without extension) so it
// lines up directly with each officer's `img` field.
const OFFICER_IMAGES = import.meta.glob('../../assets/img/national-officers/*.webp', { eager: true });
const officerImg = {};
for (const path in OFFICER_IMAGES) {
    const file = path.split('/').pop().replace(/\.webp$/i, '');
    officerImg[file] = OFFICER_IMAGES[path].default || OFFICER_IMAGES[path];
}

export default function NationalOfficers() {
    return (
        <>
            <BackLink />

            <div className="section">
                <p className="rs-eyebrow">{copy.nationalTsa}</p>
                <h1 className="cal-h1">{copy.nationalTsaOfficers}</h1>
                <p className="muted small" style={{ margin: 0 }}>{copy.meetTheStudentsElectedTo}</p>
            </div>

            <div className="no-list">
                {NATIONAL_OFFICERS.map((o) => (
                    <div key={o.id} className="no-card">
                        <div className="no-photo-wrap">
                            {officerPhoto(officerImg, o.img) ? (
                                <img className="no-photo" onError={fallbackTo(officerImg[o.img])} src={officerPhoto(officerImg, o.img)} alt={o.name} />
                            ) : (
                                <div className="no-photo" aria-hidden="true" />
                            )}
                        </div>
                        <div className="no-body">
                            <p className="rs-eyebrow" style={{ marginBottom: 2 }}>{o.role}</p>
                            <h2 className="no-name">{o.name}</h2>
                            <p className="no-meta">{o.school}</p>
                            <p className="no-meta no-meta-muted">{o.location}</p>
                            {o.email && (
                                <a className="no-email" href={`mailto:${o.email}`}>{o.email}</a>
                            )}
                            {o.bio && o.bio.map((paragraph, i) => (
                                <p key={i} className={`no-bio ${i === 0 ? 'no-bio-first' : ''}`}>{paragraph}</p>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
        </>
    );
}

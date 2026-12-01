// Every piece of editable content, under a stable key. Each document is a set of
// live objects that screens import. Their values as built are the bundled
// fallback and the template that published versions are checked against.
//
// To add content: put it in a data or content module, then list it here. The
// admin, the seed file, validation and delivery all work from this list.

import { HELP_ARTICLES, QUICK_HELP, POPULAR_TOPICS } from '../data/helpContent.js';
import { ABOUT_TSA, ABOUT_TSA_CONTENT } from '../data/aboutTsa.js';
import { ACHIEVEMENT_PROGRAM } from '../data/achievementProgram.js';
import { AWARDS_SCHOLARSHIPS } from '../data/awardsScholarships.js';
import { FORWARD_TO_FIFTY } from '../data/forwardToFifty.js';
import { LEADERSHIP_PROGRAM } from '../data/leadershipProgram.js';
import { NATIONAL_SERVICE_PROJECT } from '../data/nationalServiceProject.js';
import { PROGRAMS } from '../data/programs.js';
import { COMPETITION_REQUIREMENTS } from '../data/competitionRequirements.js';
import { COMPETITION_RULES, RULES_SOURCES } from '../data/competitionRules.js';
import { GENERAL_RULES, EVENT_RULES, reindexRules } from '../data/rules.js';
import { CONFERENCE_CONTENT } from '../data/conferenceContent.js';
import { CONFERENCE_2026_HEADER, CONFERENCE_2026_TOPICS, CONFERENCE_2026 } from '../data/conference2026.js';
import { NATIONAL_CONFERENCE, CONFERENCE_GUIDES } from '../data/nationalConference.js';
import { NATIONAL_OFFICERS } from '../data/nationalOfficers.js';
import { STATE_TSA, refreshStateDirectoryUrl } from '../data/stateTsa.js';
import { STATE_CONFERENCE_EVENTS } from '../data/stateConferenceDates.js';
import { CALENDAR_EVENTS } from '../data/tsaCalendar.js';
import { refreshNationals } from '../data/meta.js';
import { EVENT_GUIDANCE } from '../data/eventGuidance.js';
import { EVENT_THEMES } from '../data/eventThemes.js';
import { EVENT_REC_DATA, reindexEventRecData } from '../data/eventRecommendationData.js';
import { SEARCH_KEYWORDS } from '../data/eventSearch.js';
import { STEP1_INTERESTS, STEP2_WORK_OPTIONS, TIME_CHOICES, TEAM_AVAILABILITY_CHOICES, CAREER_LABELS } from '../services/recommender.js';
import { reindexQuickActions } from '../data/quickActions.js';
import { LINKS } from '../data/links.js';
import { NATIONAL_TSA } from '../data/contacts.js';
import { MEDIA } from '../data/media.js';
import privacy from '../content/legal/privacy.js';
import terms from '../content/legal/terms.js';

const uiModules = import.meta.glob('../content/ui/*.js', { eager: true, import: 'default' });

const doc = (key, group, title, routes, roots, extra = {}) => ({ key, group, title, routes, roots, ...extra });

const SCREEN_ROUTES = {
    'about-tsa-page': ['/resources/about/what-is-tsa'], 'achievement-program': ['/resources/programs/achievement-program'],
    'add-my-event-modal': ['/'], 'awards-scholarships': ['/resources/programs/awards-scholarships'], 'calendar': ['/calendar'],
    'calendar-items': ['/calendar'], 'calendar-panels': ['/calendar'], 'views': ['/calendar'], 'reminders': ['/calendar'],
    'competition-requirement-page': ['/resources/competition-requirements/eligibility-charts'],
    'competition-rule-category': ['/resources'], 'competition-rule-topic': ['/resources'],
    'conference-guides': ['/resources/national-conference/guides'], 'conference-topic': ['/resources/national-conference/dress-code'],
    'conference-topic-page': ['/resources/national-conference/2026/overview'], 'conference2026-landing': ['/resources/national-conference/2026'],
    'conference2027': ['/resources/national-conference/2027'], 'dashboard': ['/'], 'home-calendar-widget': ['/'],
    'home-leadership-links': ['/'], 'home-my-events': ['/'], 'quick-actions-editor': ['/'], 'event-card': ['/events'],
    'event-detail': ['/events'], 'event-full-page': ['/resources/events/themes'], 'event-info-modal': ['/events'],
    'event-search-page': ['/events/search'], 'events': ['/events'], 'events-shared': ['/events'], 'recommender': ['/recommend'],
    'forward-to-fifty': ['/resources/programs/forward-to-fifty'], 'help': ['/help'], 'help-article': ['/help/article/finding-events'],
    'leadership-program': ['/resources/programs/leadership-program'], 'leadership-support': ['/resources/leadership-support'],
    'national-officers': ['/resources/national-officers'], 'national-service-project': ['/resources/programs/national-service-project'],
    'not-found': ['/not-found'], 'resource-search': ['/resources/search'], 'resource-search-page': ['/resources/search'],
    'resources': ['/resources'], 'resources-event-themes': ['/resources/events/themes'], 'resources-shared': ['/resources'],
    'student-leadership': ['/resources/student-leadership'], 'settings': ['/settings'], 'legal-pages': ['/privacy', '/terms'],
    'layout': ['/'], 'error-boundary': [], 'skeleton': [], 'report-modal': ['/settings'],
    'submit-modal': ['/settings'], 'support-button': ['/events'],
};

const titleCase = (name) => name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

const screenDocs = Object.entries(uiModules).map(([path, copy]) => {
    const name = path.split('/').pop().replace(/\.js$/, '');
    return doc(`ui/${name}`, 'Screen text', titleCase(name), SCREEN_ROUTES[name] || [], { copy });
});

export const DOCUMENTS = [
    doc('legal/privacy', 'Legal', 'Privacy Policy', ['/privacy'], { doc: privacy }, { legal: true }),
    doc('legal/terms', 'Legal', 'Terms and Policies', ['/terms'], { doc: terms }, { legal: true }),

    doc('data/help', 'Help Center', 'Help articles and FAQs', ['/help'], { HELP_ARTICLES, QUICK_HELP, POPULAR_TOPICS }),

    doc('data/calendar', 'Calendar', 'National TSA calendar dates', ['/calendar', '/resources/national-conference/2027'], { CALENDAR_EVENTS }),
    // `state` may be missing from content published before it existed.
    doc('data/state-conference-dates', 'Calendar', 'State conference dates', ['/calendar'], { STATE_CONFERENCE_EVENTS }, { optionalFields: ['state'] }),

    doc('data/event-themes', 'Competitions', 'Themes and problems', ['/resources/events/themes'], { EVENT_THEMES }),
    doc('data/event-guidance', 'Competitions', 'Event guidance notes', ['/events'], { EVENT_GUIDANCE }),
    doc('data/event-recommendations', 'Competitions', 'Recommender event details', ['/recommend'], { EVENT_REC_DATA }),
    doc('data/event-search-words', 'Competitions', 'Event search words', ['/events/search'], { SEARCH_KEYWORDS }),
    doc('data/recommender-choices', 'Competitions', 'Recommender questions and choices', ['/recommend'], { STEP1_INTERESTS, STEP2_WORK_OPTIONS, TIME_CHOICES, TEAM_AVAILABILITY_CHOICES, CAREER_LABELS }, { fixedIds: true }),
    doc('data/competition-requirements', 'Competitions', 'Competition requirements', ['/resources/competition-requirements/eligibility-charts'], { COMPETITION_REQUIREMENTS }),
    doc('data/competition-rules', 'Competitions', 'Competition rules', ['/resources'], { COMPETITION_RULES, RULES_SOURCES }),
    doc('data/general-rules', 'Competitions', 'Rule summaries', ['/resources'], { GENERAL_RULES, EVENT_RULES }),

    doc('data/conference-info', 'National Conference', 'Conference topics and dress code', ['/resources/national-conference/dress-code'], { CONFERENCE_CONTENT }),
    doc('data/conference-2026', 'National Conference', '2026 conference guide', ['/resources/national-conference/2026'], { CONFERENCE_2026_HEADER, CONFERENCE_2026_TOPICS, CONFERENCE_2026 }),
    doc('data/national-conference', 'National Conference', 'Conference menu and guides', ['/resources'], { NATIONAL_CONFERENCE, CONFERENCE_GUIDES }),

    doc('data/national-officers', 'People and states', 'National officers', ['/resources/national-officers'], { NATIONAL_OFFICERS }),
    doc('data/state-tsa', 'People and states', 'State delegations', ['/resources'], { STATE_TSA }),
    doc('data/contacts', 'People and states', 'National TSA contact details', ['/resources/leadership-support'], { NATIONAL_TSA }),

    doc('data/about-tsa', 'Resources', 'About TSA', ['/resources/about/what-is-tsa'], { ABOUT_TSA, ABOUT_TSA_CONTENT }),
    doc('data/programs', 'Resources', 'Programs list', ['/resources'], { PROGRAMS }),
    doc('data/forward-to-fifty', 'Resources', 'Forward to Fifty', ['/resources/programs/forward-to-fifty'], { FORWARD_TO_FIFTY }),
    doc('data/awards-scholarships', 'Resources', 'Awards and scholarships', ['/resources/programs/awards-scholarships'], { AWARDS_SCHOLARSHIPS }),
    doc('data/leadership-program', 'Resources', 'Leadership Program', ['/resources/programs/leadership-program'], { LEADERSHIP_PROGRAM }),
    doc('data/national-service-project', 'Resources', 'National Service Project', ['/resources/programs/national-service-project'], { NATIONAL_SERVICE_PROJECT }),
    doc('data/achievement-program', 'Resources', 'Achievement Program', ['/resources/programs/achievement-program'], { ACHIEVEMENT_PROGRAM }),

    doc('data/links', 'Links and images', 'Outside links', ['/resources'], { LINKS }, { linksOnly: true }),
    doc('media/app', 'Links and images', 'Replaceable images', ['/', '/resources/national-officers', '/events'], { MEDIA }, { media: true }),

    ...screenDocs,
];

// Lists and lookups that are worked out from content.
export function reindexAll() {
    reindexRules();
    reindexEventRecData();
    refreshStateDirectoryUrl();
    refreshNationals();
    reindexQuickActions();
}

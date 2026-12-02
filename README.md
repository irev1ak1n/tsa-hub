# TSA Hub

TSA Hub is a free, student-built mobile app that makes it easier for Technology Student Association (TSA) members to explore competitions, prepare for events, and access important information in one place.

Instead of searching through multiple websites, event guides, and PDF files, TSA Hub brings competition details, eligibility requirements, deadlines, and official resources together in a mobile-friendly interface.

TSA Hub also helps students discover competitions that match their interests, organize their preparation, track important dates, and find information relevant to their state.

## Short Introduction to Capabilities 

TSA Hub allows students to explore competitive events, view eligibility requirements, themes, and competition details, and receive personalized event recommendations based on their interests and skills. The app also includes search, a calendar for conference dates and personal reminders, saved events for quick access, and resources for state TSA delegations. Students can also send feedback and report incorrect information.

# What It Can Do

## 1) Browse TSA competitive events and access detailed information about each competition.

- Explore High School and Middle School competitive events
- Search events by name and filter available competitions
- View event descriptions and competition categories
- Check team sizes and official eligibility requirements
- Find annual themes and problems
- Review preconference submission and approval requirements
- Learn about expected difficulty, preparation time, materials, and costs
- Discover related careers and skills
- Access official TSA event sources

## 2) Find TSA competitions that match your interests, experience, and preferences.

- Answer questions about your interests and skills
- Select preferred types of projects and activities
- Specify available preparation time and team preferences
- Explore competitions related to career interests
- Receive personalized event recommendations
- View recommended events with explanations of their suitability
- Compare options and explore their requirements
- Save competitions that interest you

## 3) Quickly find TSA-related information without navigating through multiple pages.

- Search across TSA resources and competition information
- Find eligibility rules and competition requirements
- Look up conference information and deadlines
- Get direct answers to supported TSA-related questions
- Access relevant resources and official sources
- Discover related information through keyword searches

## 4) Keep track of important TSA dates and organize your personal schedule.

- View national and state TSA conference dates
- Track important competition and submission deadlines
- Browse events using a monthly calendar
- Create personal events and reminders
- Add notes and details to calendar entries
- View upcoming activities from the homepage
- Export calendar events to compatible device calendars
- Set reminders (local notifications in the iOS app, browser notifications on the web), with custom timing and notification settings ([details](docs/NOTIFICATIONS.md))

## 5) Save your competitive events and organize your preparation.

- Save competitions for quick access
- View saved events directly from the homepage
- Open event details without searching again
- Remove events when they are no longer needed
- Keep saved information locally on your device

## 6) Access important TSA information through an organized resource directory.

- Learn about TSA and its programs
- Explore national competition requirements
- Review eligibility charts and submission procedures
- Find conference information and dress code guidelines
- Access themes and problems for competitive events
- Explore National TSA leadership and officers
- Find state TSA delegations and their resources
- Access official TSA websites and social media accounts
- Open official documents and external resources directly

## 7) Access frequently used tools and information from one place.

- Search TSA information from the homepage
- View upcoming calendar events
- Quickly access saved competitions
- Open the Event Recommender
- Access frequently used resources through Quick Actions
- Customize Quick Actions based on personal preferences
- Switch between Dark and Light Theme
- Explore National TSA leadership and important links

## 8) Help improve TSA Hub by sharing feedback or reporting problems.

- Submit feedback and feature suggestions
- Report incorrect or outdated information
- Contact TSA Hub support


---

# Development

TSA Hub is a React app built with Vite. It uses Supabase for its data, one small Vercel serverless endpoint (`api/submit-feedback.js`) for the feedback forms, and Capacitor to wrap the same code as an iOS app. The website and the iOS app share one codebase.

## Run it locally

You need Node.js and npm. Then run these commands.

```bash
npm install
cp .env.example .env
npm run dev
```

Open `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` before you start the dev server. The app opens at `http://localhost:5173`, and it is also reachable on your local network so you can test on a phone.

The Feedback and Report forms send their data to `/api/submit-feedback`. That endpoint only runs on Vercel, or locally with `vercel dev` and the server variables listed in `.env.example`. Everything else works with the dev server alone.

## Test and build the website

```bash
npm test
npm run build
npm run preview
```

- `npm test` runs the unit and integration tests with Vitest.
- `npm run build` creates the production bundle in `dist/`.
- `npm run preview` serves that bundle locally so you can check it.

The website deploys to Vercel automatically every time `main` is updated. The project has no ESLint or TypeScript setup.

## Build the iOS app

Apple only allows iOS builds on a Mac. If you are on Windows, use Codemagic, which builds in the cloud on macOS and is already set up in [`codemagic.yaml`](codemagic.yaml). It runs a compile check first, which needs no Apple account, and then a signed TestFlight build once you have an Apple Developer account. If you have a Mac, you can run `npm run ios:sync` and `npm run ios:open` instead.

Two guides cover the details.

- [`docs/IOS_BUILD.md`](docs/IOS_BUILD.md) has the step by step instructions, shows which steps need an Apple Developer account, and lists what stays unverified until the first cloud build.
- [`docs/APP_STORE.md`](docs/APP_STORE.md) covers the App Store guidelines, metadata and privacy answers.

## Release status

[`docs/RELEASE_CHECKLIST.md`](docs/RELEASE_CHECKLIST.md) tracks what is finished, what has been checked, what is blocked, and what only the owner can do. That last group includes the Apple Developer account, signing, screenshots and App Store review.

Security notes and the operations runbook are in [`SECURITY.md`](SECURITY.md).

## Disclaimer

TSA Hub is a student-built project that is approved by TSA and supported by the North Carolina Technology Student Association (NC TSA). It is not owned or operated by National TSA. Always confirm rules, deadlines and eligibility with the official TSA sources linked in the app.

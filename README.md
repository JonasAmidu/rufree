# RuFree

RuFree is a React Native/Expo app for finding nearby people and activity-led plans in real time. The app uses Firebase Auth and Firestore, with profile discovery, live availability, nearby activity posts, and private chats between hosts and confirmed guests.

## Current Status

- Frontend app lives in `frontend/`.
- Firebase config, Firestore rules, and indexes live at the repo root.
- Backend dependency hygiene lives in `backend/`; `backend/functions/` is currently empty.

## Features

- Email/password authentication with Firebase Auth.
- Profile setup/editing with required display name and favorite activities.
- Optional bio and photo URL.
- Live "I'm free now" availability toggle.
- Nearby people and activity discovery with radius filters.
- Activity posting with a date and time, meetup spot, optional skill level and details. The host sets 1–200 guest places, defaulting to one besides the host.
- Full plans disappear from Home and remain in My Plans for the host and confirmed guests. My Plans has Upcoming, Hosting, Joined and Previous views.
- Hosts can edit plans without removing confirmed guests. Cancelled plans move to Previous and keep their chat history.
- First-come joins with a private chat for each host and guest. Leaving reopens the place and makes that chat read-only until the same guest rejoins.
- Settings and account controls are in Profile.
- Interest matching and "available now" feed enrichment.
- Firestore security rules for users, posts, reports, and blocks.

## Tech Stack

- Expo SDK 54
- React Native 0.81
- React 19
- Firebase JS SDK 12
- Firestore/Auth
- Jest and `@testing-library/react-native`

## Project Structure

```text
rufree/
  backend/
    functions/
    package.json
    package-lock.json
  frontend/
    assets/
    src/
      components/
      firebase/
      navigation/
      screens/
      utils/
      __tests__/
    App.js
    app.json
    package.json
    package-lock.json
  firebase.json
  firestore.indexes.json
  firestore.rules
  README.md
```

## Frontend Setup

```powershell
cd frontend
npm install
npm run start
```

Expo runs on port `8083` by default.

Useful scripts:

```powershell
npm run start:clear
npm run tunnel
npm run web
npm run test:ci
npm run doctor
```

For phone testing with Expo Go, use the Expo QR code or the LAN URL shown by Metro.

## Backend Setup

```powershell
cd backend
npm install
npm audit --audit-level=moderate
npm run audit:public-profiles
```

There is no Cloud Functions implementation yet. Add functions under `backend/functions/` when server-side behavior is needed.

`npm run audit:public-profiles` is a dry run that requires Firebase Admin credentials. `npm run cleanup:public-profiles` removes legacy public email fields and rounds legacy public coordinates, and should only be run after backup and approval.

## Firebase

Firestore configuration is tracked in:

- `firebase.json`
- `firestore.rules`
- `firestore.indexes.json`

RC1 Firebase validation depends on Firebase Auth and Firestore only. Firebase Storage is wired in the frontend for future media/file uploads, but Storage is a future capability and is not required for RC1 approval.

RC1 Firebase validation checklist:

- User sign up.
- User login.
- User logout.
- Profile create/read/update.
- Activity create/read/update/join.
- Conversation creation.
- Message send/read.
- Report user/activity.
- Block user.
- Firestore security rules.
- Firestore indexes.

Deploy rules and indexes from the repo root after confirming the Firebase project target:

```powershell
firebase deploy --only firestore:rules,firestore:indexes
```

Security notes:

- Users can create/update/delete only their own profile.
- Signed-in users can read user profiles and posts for discovery.
- Public user profile writes do not include email.
- Public profile/activity locations are rounded before being stored for discovery.
- Post creation validates creator ownership, allowed fields, location shape, timestamps, tags, and initial counters.
- Guests can only change their own reaction or attendance. Firestore rejects overbooking even when a client bypasses the app transaction. Hosts can change meetup details and capacity or cancel a plan. They cannot change another person's attendance.
- The guest list and conversation creation commit together. Conversation creation and sending require the actual host and a current guest. The two participants retain read access after a guest leaves.
- Reports can be created by signed-in users but are not readable from the client.
- Blocks are owner-scoped.

Before launch, audit existing Firestore user documents for legacy email/exact-location fields and clean them after taking a backup. For dense production markets, replace bounded client-side discovery reads with geospatial/backend-filtered queries.

## Testing the web app locally

Use Node 22 or 24, a Java 21 runtime and Python 3. From the repo root, install the locked frontend dependencies and run the screen tests.

```sh
cd frontend
npm ci
npm run test:ci
npx playwright install chromium
EXPO_PUBLIC_USE_EMULATORS=1 npx expo export --platform web --output-dir dist-web/rufree
cd ..
```

In one terminal, serve only the demo export from the repo root.

```sh
python3 -m http.server 18083 --bind 127.0.0.1 --directory frontend/dist-web
```

In a second terminal at the repo root, run both automated journeys. Firebase starts disposable Auth and Firestore emulators. The browser test uses three isolated Chromium sessions and blocks external HTTP requests.

```sh
npx --yes firebase-tools@15.40.0 emulators:exec --only firestore,auth --project demo-rufree \
  "cd frontend && npm run test:plans && npm run test:browser"
```

For manual testing, run the following command in place of the automated journey. Keep the static server running and open [the local preview](http://127.0.0.1:18083/rufree/) in separate browser profiles. Use throwaway credentials. Stopping the emulator discards the demo data.

```sh
npx --yes firebase-tools@15.40.0 emulators:start --only firestore,auth --project demo-rufree
```

## Rollout

Build the two new `posts` indexes in `firestore.indexes.json` before releasing My Plans. They order hosted and joined plans by start time. The inbox uses the existing `conversations` index.

Coordinate the app and Firestore rules release. An old client omits the required `guestLimit` on new posts, and old rules reject posts containing it. Existing posts without the field keep their original ceiling of 200. No backfill is required. A missing chat can be opened from an active plan in My Plans, or from Messages while the plan is among the latest 50 posts. Older saved conversations are paged separately.

Home defaults to the Now filter. Turn it off to discover later plans. A spontaneous plan stays open for one hour. For scheduled plans without an end time, the app uses the original two-hour window after the start. Cancelled plans leave discovery immediately.

The normal build uses the configured Firebase project. Keep `EXPO_PUBLIC_USE_EMULATORS` unset for release builds. The script `frontend/scripts/live-user-smoke-sdk.mjs` creates live accounts and documents. It is not part of the local test sequence. See [the QA report](QA_REPORT.md) for current evidence and limitations.

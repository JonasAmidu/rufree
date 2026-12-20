# RuFree QA report

## Local verification on 19 December 2026

The local build passed the activity and messaging journeys. The previous June assessment describes a different build. Use the [local test instructions](README.md#testing-the-web-app-locally) to reproduce this run.

| Check | Evidence |
| --- | --- |
| Jest and React Native Testing Library | 20 suites and 74 tests passed. The starting version passed 49 tests without exercising Home or Chat. |
| Firestore emulator | All 13 tests passed using the app's Firebase functions and the tracked rules. |
| Chromium | Three isolated sessions at 390 × 840 completed signup, setup, navigation, posting, joining, messaging, leaving, editing and cancellation with location permission pending. The browser test blocked external HTTP requests. |
| Web export | Both builds passed. The local preview uses the demo project. The release bundle targets the configured Firebase project. |
| Native exports | Expo packaged the Android and iOS release JavaScript bundles successfully. Neither was run on a device. |

The browser screenshots show the [join confirmation](docs/qa/plan-joined.png), [host's full tennis plan](docs/qa/tennis-full.png) and [private chat](docs/qa/plan-chat.png) with disposable accounts.

### Local responsiveness

One Chromium run measured 234 ms from filling search to finding the matching plan, 425 ms from clicking Join to seeing confirmation and 414 ms from composing a reply to seeing it in the other session. These observations include Playwright and the local Firebase emulator. The script prints timings on each run. Production network latency, frame rate and a comparable pre-change baseline remain unmeasured.

The three-tab test passed initially but timed out on repeat runs when the local machine ran out of swap space. The browser test now keeps the host online and alternates between two isolated guest sessions. It verifies that the guest can reopen the app and see the same reply before leaving. This run passed and measured 270 ms for search, 410 ms for confirmation and 290 ms for reply delivery. A sustained three-tab load test remains outstanding.

### Release findings

- **One guest place.** The original race admitted two guests. The revised transaction allowed one. A separate direct write from the other account failed at the rules boundary. The guest could leave and someone else could join.
- **Private chat.** The first read of a missing conversation originally failed with permission denied. The two participants can now exchange messages, see the latest preview, keep read-only history after leaving and resume on rejoining. Another guest on the same plan could not read their conversation.
- **My Plans.** Filling the last place removes a plan from discovery. Hosts and guests still see the plan in My Plans. The host can edit the meetup without restarting a live plan or displacing guests. Cancelling moves the plan to Previous and closes sending in the open chat.
- **Scheduling.** Selecting Tomorrow previously posted an immediate plan if the time was blank. The form now requires a time and checks the local date. The Now shortcut restores today's date.
- **Home.** A pending location prompt previously hid the whole feed. The screen now accepts searches independently of location. Home and the tabs share live feed and user data. Long lists render in windows, and a 200-guest plan initially renders four chat buttons.
- **Rendering.** The original nearby heading measured 1.13 to 1 contrast. Both dark-background headings now pass the browser threshold of 3 to 1 for large text. Outgoing messages and inbox activity labels pass 4.5 to 1.
- **Signup.** The walkthrough exposed a missing optional bio and a pending creation timestamp. Fresh users completed setup after both fixes.

### Standards

Review found three issues. Punctuation in a user ID could cause a valid join to fail. Conversation IDs now preserve punctuation that is valid in a document ID. The inbox now uses a windowed list, and the emulator and app use the same Firebase inbox query.

### Spec

Review found four gaps. The 51st conversation was unreachable, participation service errors looked like a closed chat, a lost-place warning could survive a reopening, and transaction tests alone could miss a rules regression. The updated checks cover all four. The emulator also verified recovery when an existing guest has no saved chat.

### Remaining release checks

Build the two My Plans indexes and verify the existing inbox index in the target project. Coordinate the app and rules release. Existing plans retain their previous 200-guest ceiling. New plans require a guest limit. The new build has not been deployed or tested with live accounts. Verify both native platforms on devices. Discovery still considers the latest 50 posts and up to 100 profiles, so users may miss older open plans in busy areas.

---

# Historical report from June 2026

Generated: 2026-06-12 10:15 Europe/London

## Summary

Local QA status: PASS with RC1 Firebase Auth + Firestore validation complete.

RuFree passes local automated validation after the RC1 messaging update. The live RC1 Firebase validation now passes against `rufree-c16ed` after deploying the tracked Firestore rules and conversation feed index. Firebase Storage is wired for future use but is not required for this stage and must not block RC1 approval.

## Validation Results

### Build Validation

Command:

```powershell
cd frontend
npx expo export --platform web --output-dir dist-web
```

Result: PASS

Evidence:

- Web bundle generated successfully.
- Output directory: `frontend/dist-web`.

### Runtime Validation

Status: PARTIAL / LIVE FIREBASE PASS

Evidence:

- Static web export succeeds.
- Expo doctor passes.
- Automated screen/component tests pass.

Not completed:

- Live Expo runtime walkthrough on device/browser with a real user session.

### Dependency Audit

Frontend:

```powershell
npm audit --audit-level=moderate
```

Result: PASS, 0 vulnerabilities.

Backend:

```powershell
npm audit --audit-level=moderate
```

Result: PASS, 0 vulnerabilities.

### Route Validation

Status: PASS FOR RC1 FIREBASE SCOPE

Covered by tests:

- Auth screen.
- Profile setup.
- Profile editing.
- Home activity components/utilities.
- Messages empty/shell state.
- Settings/profile components.

Not completed:

- End-to-end navigation on live app runtime with a real user session.

### API / Firestore Validation

Status: PARTIAL

Validated locally by code/tests:

- Activity payload construction.
- Activity enrichment/filtering.
- Firestore query construction with bounded limits.
- Privacy utility coordinate rounding.
- Persisted plan conversation helpers and message send/read UI path.

Not completed:

- Firestore rules emulator tests.

Live target validation:

- Project: `rufree-c16ed`.
- Deploy: `npx firebase-tools deploy --project rufree-c16ed --only firestore:rules,firestore:indexes`.
- Script: `node scripts\live-user-smoke-sdk.mjs`.
- Result: PASS.

RC1 live Firebase checklist:

- User sign up: PASS.
- User login: PASS.
- User logout: PASS.
- Profile create/read/update: PASS.
- Activity create/read/update/join: PASS.
- Conversation creation: PASS.
- Message send/read: PASS.
- Report user/activity: PASS.
- Block user: PASS.
- Firestore security rules: PASS.
- Firestore indexes: PASS.

Out of RC1 scope:

- Firebase Storage. Storage is future capability / not required for RC1.

### Form Validation

Status: PASS / PARTIAL

Covered:

- Auth required fields.
- Profile activity requirement.
- Profile form save shape.
- Activity composer required fields and submit flow.

Gaps:

- Password reset is wired from the reachable Settings tab.
- Legal policy copy still requires approval.

### Authentication Validation

Status: PASS

Covered:

- Unit tests for sign-up, sign-in, missing fields, and Firebase configuration error messaging.
- Live Auth sign-up and Firestore profile write/read smoke path passed against the target project.
- Live activity create, profile update, activity join, conversation creation, message send/read, reports, blocks, readback, and logout passed against the target project.

Remaining:

- Legacy public profile cleanup requires Firebase Admin credentials plus backup/approval before apply mode.

### Error Handling Validation

Status: PARTIAL

Covered:

- Firebase auth configuration error.
- Profile save failure alerts.
- Activity subscription/post failure alerts.
- Sign-out failure alerts.

Gaps:

- Offline/retry behaviour is not tested.
- Firestore permission-denied paths are not tested against emulator/live rules.

## Commands Run

```powershell
cd frontend
npm run test:ci
npm audit --audit-level=moderate
npx expo-doctor
npx expo export --platform web --output-dir dist-web
node scripts\live-user-smoke-sdk.mjs
```

```powershell
cd backend
npm audit --audit-level=moderate
```

## Results

- Jest: 17 suites passed, 49 tests passed.
- Frontend audit: 0 vulnerabilities.
- Backend audit: 0 vulnerabilities.
- Expo doctor: 18/18 checks passed.
- Web export: passed.
- Live Firebase RC1 script: passed.

## Defects Found

Resolved:

- Frontend dependency advisories: fixed.
- Public user docs storing email: fixed for new writes and blocked by rules on create.
- Public exact coordinates: mitigated for new writes by coordinate rounding.
- Unbounded realtime post/user reads: bounded.
- Persisted conversation/message UI and Firestore helpers: fixed locally.

Remaining:

- Legacy Firestore data cleanup not performed.
- Report/block UI workflows are implemented, but moderation review operations are not.
- Password reset is wired; legal policy copy remains incomplete.
- Firestore rules emulator tests missing.
- Firebase Storage disabled or untested is not an RC1 blocker.

## QA Verdict

RuFree is locally stable and now has a live-validated persisted messaging path. RC1 readiness should be judged on Auth + Firestore validation only; Storage is future capability / not required for RC1.

Recommended current RRS: 96 / 100. RC1 Auth + Firestore validation is achieved. Remaining non-RC1-critical items are legacy data cleanup approval, legal policy copy, and optional emulator/runtime walkthrough depth.


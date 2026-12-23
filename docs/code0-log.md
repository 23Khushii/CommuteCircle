# CommuteCircle development log

This log records how I used the Code0 VS Code extension on CommuteCircle, what I checked independently and what changed as a result.

## Activity 1 — Architecture and functional review

**Reviewed commit** `93f7dcb` on `main` · 22 December 2026

### Goal

I wanted to understand how a seat request moves from the React interface to MongoDB and check whether the application protects ride capacity, community access and meeting details.

### How I used Code0

I asked Code0 to review the application without editing files. It traced the React components, Express routes, Mongoose models and shared matching and expense functions. It also ran the seven domain tests, which passed. It reviewed the MongoDB integration tests without executing them during this activity.

Code0 identified three issues worth addressing early. The email sign-in flow revealed whether a mailbox was registered before verification. A temporary network failure could stop automatic updates. An unanswered request could remain pending after departure. Code0 also explained how the ride document's version check protects the final seat when two approvals compete.

### What I independently verified

Before the source review, I used two browser sessions with fictional demo accounts to check the request and approval flow.

| Check | What I observed |
| --- | --- |
| Anaya requested Isha's Kothrud Depot to Hinjawadi Phase 1 ride | Isha saw one pending request. All three passenger seats remained available. |
| Isha accepted the request | Anaya saw Accepted and two of three seats available. Her share was ₹160, half the ₹320 total. |
| I signed in as Kabir | Women-only rides were hidden from his ride list. |

These checks covered the visible demo workflow. They did not independently establish email privacy, API authorization or concurrent approval behaviour.

### Outcome

The review established a baseline for the ride workflow and identified authentication privacy as the first fix to investigate. This activity did not change application code. The reported defects remained open at the end of the review.

## Activity 2 — Authentication Privacy and Secure Profile Onboarding

### Objective

Resolve three authentication issues identified during the
initial architectural review.

- Account registration status was exposed before email verification.
- Invalid profile details consumed an otherwise valid OTP.
- Display names containing only punctuation were accepted.

### How I Used Code0

I asked Code0 to inspect the authentication lifecycle and propose
a minimal implementation plan before modifying the source code.

Code0 proposed separating email verification from profile creation
using a temporary, single-use onboarding token.

I requested two additional refinements.

- A fresh five-minute profile completion window after successful
  OTP verification.
- Isolated authentication tests to preserve production rate limits.

Code0 implemented the approved changes across the authentication
API, React components and regression tests.

### Implementation

- Uniform OTP request responses for approved email addresses.
- Single-use verification and profile completion tokens.
- Unicode-aware display-name validation.
- Server-derived community membership.
- Protection against concurrent token reuse.
- Preservation of existing demo authentication.

### Independent Verification

Code0 initially encountered a MongoDB connectivity limitation
and completed its tests using a temporary MongoDB instance.

I independently verified the implementation against the project's
Docker Compose MongoDB 7 instance on port 27019.

Commands executed:

    docker compose up -d --pull never
    docker compose ps
    $env:TEST_MONGODB_URI="mongodb://127.0.0.1:27019"
    npm.cmd test
    npm.cmd run build
    git diff --check

Results:

- 19 automated tests passed.
- 0 failures.
- 0 skipped tests.
- Production build completed successfully.
- Git whitespace checks passed.
- Existing demo ride discovery remained accessible.

Authentication integration tests used mocked email delivery.
Live SMTP delivery was not independently verified.

### Outcome

The revised authentication flow prevents premature disclosure
of registration status and allows users to correct invalid
profile information without requesting another OTP during
the verified onboarding window.

No additional dependencies or database migrations were required.

Implementation commit: `93ea062`

## Activity 3 — Ride Discovery and Time-Based Matching

### Problem identified

During manual testing, I noticed that selecting certain departure
times produced empty results because the demo timetable contained
limited departures. The women-only preference was also difficult
to discover because it was hidden within advanced filters.

### How I used Code0

I used Code0 to inspect the existing ride discovery logic,
demo data generation and filtering behaviour.

I requested improvements that would preserve existing bookings,
community restrictions and geographical matching logic.

Code0 assisted with:

- Generating a deterministic timetable covering remaining departures
  today and three upcoming IST calendar days.
- Expanding the demo timetable to 30 scheduled rides per complete day.
- Supporting exact-time searches and configurable time flexibility.
- Handling midnight boundaries for dated and undated searches.
- Making the women-only preference independently accessible.
- Distinguishing exact and nearby route matches.
- Suggesting alternative departures when no matching time is available.
- Adding regression tests for filtering and booking preservation.

### Independent verification

I independently ran the test suite against MongoDB 7 using Docker
and completed a production build.

- 26 automated tests passed.
- Zero failures and zero skipped tests.
- Production build completed successfully.
- Git whitespace checks passed.

I also manually verified:

- Additional demo profile selection.
- Ride availability across different departure hours.
- Exact and nearby route matching.
- Combined women-only and vehicle filters.
- Alternative departure suggestions.
- Preservation of existing bookings.
- Responsive behaviour on mobile screens.

### Outcome

Ride discovery became more useful across different commute times.
Users can adjust their departure flexibility and discover nearby
alternatives while retaining their existing preferences.

Existing bookings and ride history are preserved during demo
data regeneration.

### Limitations

Demo departures are simulated. Geographic matching uses straight-line
distance between predefined stops. Actual road travel times may differ.
Hourly availability depends on the selected route, community,
eligibility and remaining seat capacity.

### Pre-merge review and refinements

Before merging, I used Code0 to conduct a read-only review
of the complete ride discovery implementation.

The review identified five defects and five optional
improvements, with no critical or high-severity regressions.

I evaluated the findings and prioritized the following changes:

- Corrected outdated README descriptions of ride discovery.
- Disabled time flexibility when no departure time is selected.
- Restored default flexibility when clearing departure time.
- Documented legacy timetable host-assignment limitations.
- Extended database regression coverage for withdrawn and
  declined requests, legacy bookings and duplicate prevention.

Existing automatic refresh and map resizing issues were
identified for a separate reliability improvement.

### Independent verification after refinements

Code0 encountered a MongoDB connection timeout during its
verification. I independently reran the complete test suite
against my Docker MongoDB 7 instance.

- 26 tests passed, with zero failures or skipped tests.
- Production build completed successfully.
- Extended database preservation assertions passed.
- Manually verified time selection, clearing, flexibility
  restoration and alternative departure suggestions.
- Confirmed unrelated filters remain selected when clearing time.

The refinements were verified before merging the feature.

## Activity 4 — Ride Lifecycle, Booking Integrity and Expense Accuracy

### Problem identified

I identified potential inconsistencies in booking status,
departure validation, expense previews and meeting-point
privacy across different stages of a ride.

### How I used Code0

I used Code0 to investigate the existing implementation,
reproduce suspected defects and prepare a correction plan.

The investigation distinguished confirmed defects from
behaviour already handled correctly by the application.

One specific issue involved a returning passenger receiving
an incorrect expense preview after withdrawing and requesting
a seat again.

For a total fare of 101 paise shared between three participants,
the existing preview predicted 33 paise for the returning
passenger, while the actual allocation was 34 paise.

### Implementation

Code0 assisted with the following improvements:

- Derived pending-request expiry at departure without
  requiring background jobs or additional database writes.
- Separated ride lifecycle from individual booking outcomes.
- Restricted private meeting instructions after ride closure.
- Calculated prospective passenger shares using the existing
  allocation order and integer-paise arithmetic.
- Strengthened departure validation across the frontend,
  API and database schema.
- Centralized shared availability rules.
- Added regression tests for application logic, database
  workflows and rendered React components.

### Independent verification

Code0 encountered a MongoDB connection timeout during
verification. I independently executed the complete test
suite using MongoDB 7 running through Docker.

- 32 automated tests passed.
- Zero failures and zero skipped tests.
- Production build completed successfully.
- Git whitespace checks passed.

I manually verified departure restrictions, booking expiry,
meeting-point visibility, completed and cancelled ride
behaviour, expense allocation and mobile responsiveness.

The automated tests also verified concurrent seat approval,
invalid departure rejection, returning-passenger allocation
and role-specific interface behaviour.

### Outcome

The application now presents more consistent booking history,
protects meeting instructions after ride closure and provides
more accurate prospective expense calculations.

Existing authentication, community restrictions, discovery
logic and booking concurrency protections were preserved.

### Limitations

Participation is inferred from accepted bookings at ride
completion. Physical attendance is not independently verified.

Savings are estimates, and the application does not process
payments. Meeting instructions remain available to authorized
participants until the host explicitly closes the ride.

### Pre-merge review and refinements

I used Code0 to independently review the implementation
against the main branch.

The review found no critical, high or medium-severity
functional defects.

Code0 additionally exercised 840 in-memory fare allocation
scenarios covering different passenger capacities, request
ordering and fare remainders.

I approved three follow-up improvements:

- Corrected the README explanation of prospective fares.
- Added direct regression coverage for estimated savings
  across mixed booking histories.
- Strengthened rendered component assertions for participation
  badges, monetary amounts and price visibility.

### Final independent verification

I reran the complete test suite using Docker MongoDB 7.

- 33 automated tests passed.
- Zero failures and zero skipped tests.
- Production build completed successfully.
- Git whitespace checks passed.

I also inspected the updated ride cards, estimated savings
display and prospective fare calculations in the browser.

A ride costing ₹210 correctly displayed a prospective
share of ₹105 for the first passenger joining the host.

The implementation was verified before merging.

## Activity 5 — Map Experience and Application Reliability

### Problem identified

During application testing, I identified opportunities to
improve geographical context and application behaviour during
temporary network interruptions.

Earlier Code0 reviews had also identified two existing issues.
Automatic refresh could stop after a failed request, and resizing
the map could restore coordinates from a previously selected ride.

### How I used Code0

I asked Code0 to investigate the Leaflet implementation,
network request lifecycle, loading states, booking feedback
and accessibility.

The investigation identified nine defects and four optional
improvements or verification risks.

I reviewed the proposed solutions and approved targeted
improvements while excluding external routing services,
live GPS tracking and additional dependencies.

### Implementation

Code0 assisted with the following improvements:

- Made OpenStreetMap the default geographical street map.
- Retained a local schematic fallback for unavailable map tiles.
- Corrected map synchronization and resizing behaviour.
- Improved pickup and destination marker readability.
- Added persistent loading recovery and retry controls.
- Implemented automatic refresh recovery with bounded backoff.
- Protected against stale responses and duplicate submissions.
- Distinguished successful ride updates from failed refreshes.
- Improved keyboard accessibility, dialog focus and mobile layouts.

### Independent verification

Code0 completed 26 standalone tests but encountered a
MongoDB connection timeout during integration testing.

I independently executed the complete test suite against
MongoDB 7 running through Docker.

- 42 automated tests passed.
- Zero failed or skipped tests.
- Production build completed successfully.
- Git whitespace checks passed.

I manually checked geographical map rendering, ride selection,
map synchronization, responsive layouts, diagram switching
and existing booking workflows.

Automated regression tests also covered:

- Failed initialization and successful recovery.
- Polling backoff and reconnection.
- Session expiry and stale response protection.
- Duplicate submission prevention.
- Unconfirmed mutation outcomes.
- Map tile failures and timeout fallback.

### Outcome

The application provides clearer geographical context,
more consistent ride selection and improved recovery from
temporary connectivity failures.

Existing authentication, community access restrictions,
ride matching and expense calculations were preserved.

### Limitations

Street maps depend on an external OpenStreetMap tile service.
The local schematic provides a fallback for map display within
an already-loaded application.

Distances represent straight-line geographical distances.
The application does not calculate driving routes, provide
live GPS tracking or support fully offline operation.

Client-side duplicate submission protection cannot guarantee
exactly-once execution across independent browser sessions.

### Final pre-merge engineering review

I requested a focused Code0 review of the completed
implementation before merging.

The review identified three remaining edge cases:

- An unconfirmed withdrawal could retain previously
  authorized meeting information.
- Map timeout protection did not cover subsequent
  tile-loading cycles.
- Incomplete passenger acknowledgements could cause
  ride details to fail during rendering.

I approved targeted corrections and requested regression
tests for each scenario.

The revised implementation removes sensitive cached
information during uncertain access-revoking operations,
restores timeout protection for subsequent map loads
and validates passenger acknowledgements before applying
them to the interface.

### Final independent verification

I independently reran the complete test suite using
Docker MongoDB 7.

- 45 automated tests passed.
- Zero failures and zero skipped tests.
- All three additional regression tests passed.
- Production build completed successfully.
- Git whitespace checks passed.

The corrections required no additional dependencies,
backend changes or database migrations.
# CommuteCircle

CommuteCircle helps people at the same Pune workplace or college find a carpool or share a cab. A commuter can look for a ride near both ends of their journey, see what they would pay if accepted next, and request a seat. The host shares exact meeting instructions only with confirmed riders while the trip is open.

**[Run the demo](#run-the-local-demo)** · [Try a booking](#try-a-booking) · [Mobile view](docs/mobile.png) · [Code0 development log](docs/code0-log.md)

![Find a ride in Pune using pickup, destination and departure filters alongside the map](docs/discover.png)

## Run the local demo

Use **Node.js 22.12 or later**, npm, Git and Docker with Compose. On Windows, start Docker Desktop in Linux container mode. The demo uses fictional accounts and requires no email setup, map key or `.env` file.

### Windows PowerShell

```powershell
git clone https://github.com/23Khushii/CommuteCircle.git
Set-Location CommuteCircle
docker compose up -d
npm.cmd run setup
npm.cmd run demo
```

### macOS or Linux

```bash
git clone https://github.com/23Khushii/CommuteCircle.git
cd CommuteCircle
docker compose up -d
npm run setup
npm run demo
```

Open **[http://127.0.0.1:5100](http://127.0.0.1:5100)**. If you already have the repository, start with the Docker command from the project root.

- `setup` installs dependencies from the lockfile and builds the React client. Express serves the client and API together. Rebuild with `npm run build` after client changes and restart Node after server changes.
- Docker runs MongoDB 7 on `127.0.0.1:27019`. The app uses port `5100` unless you set `PORT`. If the MongoDB image is already cached, you can use `docker compose up -d --pull never`.
- Stop Node with **Ctrl+C**, then run `docker compose down`. The database volume persists. Restarting the demo ends demo sessions and preserves rides and bookings.

## Try a booking

Use two browser windows, one regular and one private, or use **Switch commuter** from the avatar menu. [View demo sign-in](docs/login.png).

1. **Find a ride as Anaya Shah.** Choose tomorrow's date in IST and search from **Kothrud Depot** to **Hinjawadi Phase 1**. Open Isha Patil's **8:30 AM** carpool. On fresh demo data, the three passenger seats are free. Anaya sees a ₹160 estimate for the ₹320 trip. The meeting point is hidden.
2. **Request a seat.** Sign in as **Isha Patil** and open **My rides → Details**. A pending request leaves all three seats available. Accept Anaya to confirm her seat. Two seats remain and both participants now have a ₹160 share.
3. **Check access as Anaya.** Open **My rides** and view the meeting instructions. Withdraw before departure to release the seat and remove access. Use **Refresh** to see another session's changes immediately.
4. **Compare communities.** Check the women-only filter as Anaya, then switch to Kabir. Women-only rides are hidden from ineligible accounts. Sam and Nisha belong to a separate college community.
5. **Offer a ride.** Select a carpool or shared cab, choose stops on the map or from the lists, then enter a departure, seats, total cost and a fictional public meeting point. The group arranges any cab booking separately.

### Booking screenshots

| What to look for | Screenshot |
| --- | --- |
| Women-only results for a self-declared eligible member | [Filtered rides](docs/filters.png) |
| A ₹225 estimate for joining a ₹450 shared cab, with meeting instructions hidden | [Before requesting a seat](docs/details.png) |
| Anaya’s pending requests and an accepted ride in the same list | [My rides](docs/requests.png) |
| An accepted passenger sees the meeting point and a ₹160 share of Isha’s ₹320 trip | [Accepted ride](docs/confirmed.png) |

The screenshots show different demo rides. Dates, availability and estimates depend on the saved bookings.

At startup, the demo adds missing future departures for the rest of today and the next three full IST dates. Each full day has 30 scheduled departures across both communities. Your results depend on community, eligibility, availability and filters. If you have already used the sample ride, choose another upcoming date.

<details>
<summary>Note for existing demo databases</summary>

Reseeding preserves previous host assignments and bookings. On older dates, Isha may still host the 10 AM outbound trip while Priya hosts its 8 PM return.

</details>

## How ride matching works

CommuteCircle uses 22 predefined Pune stops. The server limits rides by community and women-only eligibility. Discovery excludes unavailable departures and applies the selected vehicle, stops, time and other preferences.

- **Nearby stops.** Each selected endpoint must be within the chosen radius. The default is 3 km. Select zero for exact stops. Distances use the Haversine formula and approximate stop coordinates.
- **Departure time.** Choose an exact time or a window of ±15, ±30, ±60 or ±120 minutes. Both boundaries count. Clearing the time disables flexibility and restores the one-hour default.
- **Midnight.** Without a date, 11:50 PM and 12:10 AM are 20 minutes apart. Selecting a date restricts matches to that IST calendar day.
- **Alternatives.** If the time window excludes every candidate, the app can suggest the nearest departure that still meets the other requirements.

For filtered searches, lower scores rank first. Unselected criteria contribute zero. Earlier departures break ties.

```text
score = pickup distance (km) + drop-off distance (km) + time difference (minutes) / 10
```

### Maps and privacy

Leaflet displays [OpenStreetMap](https://www.openstreetmap.org/copyright) street tiles by default when online. The tile provider receives network information such as the browser's IP address and the approximate area in view. The app uses public stop coordinates and keeps private meeting instructions out of tile URLs.

**A** marks pickup and **B** marks the destination. The dashed line shows straight-line distance. Road distance, detours and travel time can differ. Use **Diagram** to switch to a local illustration. If street tiles fail or stall, the loaded app can fall back to that diagram. Starting the app and making bookings still require connectivity to the server.

## Seats, expenses and privacy

- Each rider can request one seat. The host approves or declines requests. Unanswered requests appear expired at departure. Ride status and each passenger's booking outcome are tracked separately.
- The host and accepted riders can see meeting instructions while the ride remains open, including after departure until the host closes it. Completion or cancellation removes access.
- The host shares the cost with accepted riders. On a ₹320 ride, two participants pay ₹160 each. With the host and three passengers, each pays ₹80. The preview assumes acceptance next and can change as people join or withdraw.
- All calculations use integer paise. Remainders go to the host first, then accepted passengers in original request order. For ₹1.01 split three ways, the shares are 34, 34 and 33 paise.
- Estimated savings sum the full trip cost minus the member's share for each completed ride they hosted or joined. This assumes the member would otherwise have paid the entire fare. Acceptance stands in for attendance.

## Architecture

The MERN application uses **MongoDB 7, Express 5, React 19 and Node.js**. Vite builds the frontend. Mongoose embeds seat requests in each ride document, so competing approvals for the last seat use a single version-checked write. A stale update returns HTTP 409 and the client refreshes the ride data before the user retries.

| Location | Responsibility |
| --- | --- |
| `client/main.jsx`, `client/Account.jsx` | Startup, sessions, demo profiles and email onboarding |
| `client/Board.jsx`, `client/Rides.jsx` | Search, offers, host decisions, ride history and savings |
| `client/Map.jsx`, `client/tiles.js` | Leaflet markers, viewport updates and tile fallback |
| `client/reliability.js` | Request coordination, timeouts, retries and uncertain outcomes |
| `shared/trips.js` | Stops, distance, ranking, eligibility, time bounds and fare calculations |
| `server/app.js`, `server/rides.js` | Express routes, access rules, ride transitions and fields visible to each viewer |
| `server/db.js`, `server/demo.js` | Mongoose schemas and repeatable sample data |

The board normally refreshes every 20 seconds. After a temporary failure it waits 40 seconds, then up to 80 seconds between attempts. A confirmed save and a failed refresh are reported separately. If a save cannot be confirmed, the app refreshes data and asks the user to review the outcome before resubmitting. It never automatically repeats the write.

<details>
<summary>API reference</summary>

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/config` | Read sign-in mode and options |
| POST | `/api/demo` | Select a fictional commuter in demo mode |
| POST | `/api/code`, `/api/verify` | Request and verify an email code |
| POST | `/api/profile` | Complete a new profile after email verification |
| POST | `/api/logout` | Clear the session cookie |
| GET | `/api/trips` | Retrieve visible rides and personal history |
| POST | `/api/trips` | Offer a ride with the fare in paise |
| POST | `/api/trips/:id` | Request, withdraw, accept, decline, cancel or complete |

POST requests require JSON and the header `X-Commute: 1`. The server derives community membership and ownership from the session. Error responses include 400 for invalid input, 401 for missing authentication, 403 for insufficient permissions, 404 for hidden rides, 409 for conflicts and 429 for rate limits.

</details>

## Optional email mode

Copy [`.env.example`](.env.example) to `.env` in the project root. Keep the file private. Configure `COMMUNITY_DOMAINS` with comma-separated exact domains, `SMTP_URL` with a Nodemailer transport URL, and `MAIL_FROM` with an authorized sender. Use an SMTP test inbox or a provider you control. Generate a private `JWT_SECRET` locally with the following command.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set the secret in `.env`. Stop the demo and run `npm start` (`npm.cmd start` in PowerShell). Email mode uses a separate database. Each allowed domain defines a circle, so avoid shared public email domains.

Codes are held in memory and expire after ten minutes or five failed attempts. New members have five minutes after verification to complete a profile using a single-use token. Sessions use a signed, HTTP-only SameSite cookie lasting eight hours. Verification establishes mailbox access. Names and women-only eligibility are self-declared.

## Run the tests

Start MongoDB and run from the project root after setup. Use a local test instance. The integration suite creates a randomly named database and removes it after the run.

**PowerShell**

```powershell
$env:TEST_MONGODB_URI="mongodb://127.0.0.1:27019"
npm.cmd test
npm.cmd run build
```

**macOS or Linux**

```bash
TEST_MONGODB_URI=mongodb://127.0.0.1:27019 npm test
npm run build
```

The final feature-branch run passed **45 tests with zero failures and zero skips** against Docker MongoDB 7. The production build also passed. Without `TEST_MONGODB_URI`, the database suite skips.

Coverage includes competing approvals for the last seat, meeting-point privacy, community restrictions, departure boundaries, fare rounding, rendered React components, stale responses and map fallback. Email tests capture outgoing codes through a test callback. Live SMTP delivery remains unverified.

## Development with Code0

I used ChatGPT Codex for the initial implementation, tests and documentation. I then used the Code0 VS Code extension to investigate issues, review proposed changes and implement fixes. I selected the changes to keep and verified the results locally. The [development log](docs/code0-log.md) records the five activities, including the checks I ran separately when Code0 could not reach Docker.

| Activity | How Code0 helped | What I checked independently |
| --- | --- | --- |
| 1. Architecture | Traced seat requests from React to MongoDB and identified privacy and refresh issues | Used two browser sessions to check approval, seat counts and women-only visibility |
| 2. Authentication | Separated code verification from profile creation and added single-use onboarding | Ran 19 tests against Docker MongoDB, including invalid profiles and concurrent token use |
| 3. Ride discovery | Expanded the demo schedule and added time flexibility and nearby alternatives | Checked combined filters, booking preservation and mobile layouts. All 26 tests passed |
| 4. Booking integrity | Reproduced a one-paisa preview error and corrected lifecycle and privacy handling | Checked withdrawal, expiry, trip closure and fare displays. All 33 tests passed |
| 5. Maps and reliability | Corrected map focus, refresh recovery and handling of uncertain saves | Checked street maps, diagram switching and ride selection. All 45 tests passed |

## Scope and limitations

CommuteCircle is a localhost prototype for small communities. Keep demo accounts local, use fictional trip details and choose public meeting places. The app coordinates seat requests. Users arrange cabs and payments themselves.

There is no live GPS tracking, emergency assistance, identity vetting or attendance confirmation. Client-side duplicate protection cannot guarantee exactly-once execution across tabs. Public deployment would require HTTPS, secure cookie settings, shared session and code storage, moderation, reporting tools, a privacy review and a suitable tile service.

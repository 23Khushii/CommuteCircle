# CommuteCircle

A Pune commuter can offer empty seats or coordinate a shared cab with people from the same college or workplace. Riders search nearby meeting areas and departure times, request a seat, and see the exact meeting instructions after approval.

![Discover Pune rides](docs/discover.png)

## Run the local demo

Use Node.js 22.12+ (tested on Node 24), npm and Docker Desktop running Linux containers. In PowerShell, open the extracted folder containing package.json. No email, map key or .env is needed for this mode.

```powershell
docker compose up -d
npm.cmd run setup
$env:TEST_MONGODB_URI="mongodb://127.0.0.1:27019"
npm.cmd test
npm.cmd run demo
```

Open [CommuteCircle](http://127.0.0.1:5100). The demo uses a dedicated MongoDB database on port 27019. If mongo:7 is already cached, Docker also accepts `docker compose up -d --pull never`. For macOS or Linux, use npm in place of npm.cmd and set the test variable with export. Run commands from the project root. Use Ctrl+C to stop Node and `docker compose down` to stop MongoDB. The volume persists.

Setup installs locked dependencies and builds the React client. Rebuild after frontend changes with `npm run build` and refresh. Restart Node after server changes. PORT can override 5100. Demo sign-ins expire on restart, while the data remains. On startup, demo mode adds missing future departures for the rest of today and the next three complete IST calendar days. Each complete day has 30 scheduled departures across both communities.

Reseeding preserves existing rides, hosts and bookings. In older demo databases, the 10:00 outbound ride may still belong to Isha while Priya hosts the 20:00 return.

## Two-minute tour

1. Choose **Anaya Shah**, a member of Studio Pune. Filter from Kothrud Depot to Hinjawadi Phase 1. Open Isha's 8:30 AM carpool. With all three passenger seats free, Anaya's estimated share is ₹160 if accepted next, splitting the ₹320 fare with Isha. At full occupancy, each of the four participants would pay ₹80. The exact meeting point is hidden.
2. Select **Request a seat**. Switch using the avatar in the header, then **Switch commuter**. Choose **Isha Patil** and open **My rides**. In the ride details accept Anaya. The two confirmed shares are now ₹160 each and two seats remain.
3. Switch back to Anaya, open My rides and check the confirmed meeting point. Withdraw before departure to release the seat. For simultaneous sessions use a regular and a private window. Refresh to see changes from another session, or wait about 20 seconds.
4. Try **Offer a ride**. Choose Carpool or Shared cab, select stops on the map or in the dropdowns and enter a public landmark, future departure, passenger seats and total trip cost. A shared cab must be booked independently.
5. Compare the rides visible to Kabir and Anaya. Only self-declared women can see women-only trips. Sam and Nisha see a separate college community.

![Host after approving a seat](docs/confirmed.png)

[Demo sign-in](docs/login.png) · [Mobile view](docs/mobile.png)

## How matching and expenses work

- Search uses 22 approximate Pune stops. The pickup and drop-off must each be inside the selected radius, default 3 km. Zero means exact stop. The lower the sum of the two straight-line distances in km plus time difference in minutes divided by ten, the higher the rank. Unselected fields add zero. Equal ranks use earlier departure first.
- Select a departure time in IST to enable flexibility. Choose exact time, ±15 minutes, ±30 minutes, ±60 minutes (the default) or ±120 minutes. Both boundaries count. Clearing the time restores the default.
- Without a date, searches wrap around midnight, so 23:50 and 00:10 are 20 minutes apart. Selecting a date limits results to that IST calendar day and disables wrapping.
- Eligible members can toggle **Women only (self-declared)** independently of the vehicle filter.
- If no rides match the time window, the board suggests the nearest available departure that meets all other filters, when one exists. View rides at that time or clear just the time filter.
- The illustrated diagram works offline after setup. Its background is decorative. The optional online street layer loads [OpenStreetMap](https://www.openstreetmap.org/copyright) tiles in Leaflet. It sends tile requests to the provider. The dashed line shows point-to-point distance, not road directions or actual detours.
- One seat per member. Pending requests leave capacity unchanged. A host approves or declines each request. Withdrawing before departure frees a confirmed seat. The host can cancel an open trip or complete it after departure.
- The host enters total trip cost. Confirmed participants include the host. Integer division in paise assigns the remainder one paisa at a time, starting with the host, then confirmed riders in request order. The displayed estimate assumes you are accepted next with no other changes to the group before then. Estimates may change as participants join or withdraw. Estimated savings sum each completed ride's total minus the member's share, assuming they would have paid the full cost alone.

## Architecture

React and Vite render the board and forms. Express serves the build and JSON API from the same origin. Mongoose stores members and ride documents in MongoDB 7. Requests are embedded in a ride so a single version-checked write can protect the last seat. A conflicting write returns 409. Refresh before retrying.

| Location | Responsibility |
| --- | --- |
| client/Account.jsx | Demo switcher and email entry |
| client/Board.jsx, Rides.jsx, Map.jsx | Filters, seat decisions, map controls and trip history |
| shared/trips.js | Stop coordinates, Haversine distance, ranking, expense calculation |
| server/app.js | Sessions, validation, tenant restrictions, request limits and HTTP errors |
| server/rides.js | Ride transitions and per-viewer fields |
| server/db.js, demo.js | MongoDB schemas and sample data |

| Endpoint | Purpose |
| --- | --- |
| GET /api/config | Read mode and sign-in options |
| POST /api/demo | Choose a fictional member in demo mode only |
| POST /api/code, /api/verify | Request and verify a code in email mode only |
| POST /api/logout | Clear the local cookie |
| GET /api/trips | Return visible upcoming rides plus the viewer's own history |
| POST /api/trips | Offer a ride, with fare in paise |
| POST /api/trips/:id | Request, withdraw, accept, decline, cancel or complete |

POSTs require JSON and X-Commute set to 1. The server derives membership and ownership from the session. Invalid data returns 400, missing login 401, insufficient permissions 403, hidden rides 404, stale state 409 and rate limits 429.

## Email mode

Use a local SMTP test inbox or a provider you control. Copy .env.example to .env in the project root. Set COMMUNITY_DOMAINS to comma-separated exact domains, SMTP_URL to a Nodemailer transport URL, MAIL_FROM to an authorized sender and JWT_SECRET to a strong random value. Generate one locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep secrets out of Git. Run `npm start` instead of demo. This mode uses a separate database and requires email codes. Avoid personal email domains shared by unrelated organizations.

One domain defines one circle. Codes expire after ten minutes and five attempts. Codes are held in process memory. A signed, HTTP-only SameSite cookie lasts eight hours. Verification establishes access to a mailbox only. Names and women-only eligibility are self-declared. No government identity or employment verification is performed.

## Verification and limits

`npm test` runs Node tests. Set TEST_MONGODB_URI as above for HTTP and database coverage. Without it the database suite skips. Tests use a randomly named database and remove it after the run. Email tests capture the sender callback without sending messages. Tests cover access, matching, money rounding, request transitions, meeting privacy and a simultaneous last-seat approval.

This is a localhost prototype. Do not expose demo accounts to the internet or use real travel details. No live tracking, SOS, real cab dispatch, money collection, vetted drivers or safety guarantee. No blocking, rating or reporting tools. Use public meeting places. A production deployment would need HTTPS, secure cookies, moderation, abuse handling, privacy controls, a shared session/code store and appropriate tile service. Results load in memory for small communities. There is no guarantee of route overlap, punctuality or actual savings.

## Development assistance

ChatGPT Codex assisted with the initial implementation, tests and documentation. Independent verification and project-specific Code0 activities should be recorded by the developer before assessment submission.

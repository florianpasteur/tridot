# @flow-js/tridot

An unofficial JavaScript client for the [Tridot](https://app.tridot.com/) athlete API.

> **Note**
> This is not affiliated with or endorsed by Tridot. The library calls the
> same endpoints used by the Tridot web app and may break at any time.

For a runnable end-to-end example (login, walk two weeks of training, and
export each session as a `.fit` file plus its raw JSON), see
[`examples/example.js`](./examples/example.js).

## Install

```bash
npm install @flow-js/tridot
```

Requires Node.js 18+ (uses the global `fetch`).

## Quick start

```js
import { createClient, login } from '@flow-js/tridot';

const profile = await login('me@example.com', 'my-password');

const tridot = createClient({
  token: profile.authToken,
  athleteId: profile.athleteProfile.athleteId,
});

const day = await tridot.dayDetails('2026-07-30');
console.log(day);
```

## API

### `login(email, password, options?)`

Authenticates against Tridot and returns the response body, including
`authToken` and the athlete profile.

```js
const profile = await login('me@example.com', 'pw');
profile.authToken; // string
profile.athleteProfile.athleteId; // number
```

`options` is forwarded to the underlying request (e.g. `fetchImpl`, `baseUrl`).

### `createClient({ token, athleteId, baseUrl?, fetchImpl? })`

Creates a client bound to one athlete + auth token.

| Option       | Required | Description                                                          |
| ------------ | -------- | -------------------------------------------------------------------- |
| `token`      | yes      | Bearer token returned by `login()`                                   |
| `athleteId`  | yes      | Athlete (member) id                                                  |
| `baseUrl`    | no       | Override the API base URL (default `https://api.tridot.com`)         |
| `fetchImpl`  | no       | Custom fetch implementation (e.g. for tests or older Node versions)  |

The returned client exposes:

#### `client.dayDetails(date)`

Fetches the schedule for a single day. `date` is `YYYY-MM-DD` (`MM/DD/YYYY`
also works).

```js
const day = await tridot.dayDetails('2026-07-30');
day.phaseId; // current training phase, needed by createSession
```

#### `client.createSession(session)`

Creates a strength/custom session on the athlete's calendar.

```js
const day = await tridot.dayDetails('2026-07-30');

const created = await tridot.createSession({
  name: 'Push day',
  date: '2026-07-30',
  time: '6:00 AM',
  phaseId: day.phaseId,     // required
  durationSeconds: 3600,    // optional, default 3600
  sessionType: 'strength',  // optional, default 'strength'
  location: 'Home',         // optional
  sessionDetail: {
    warmUp: '10 min easy bike',
    mainSet: '5x5 squats @ 80%',
    coolDown: 'Stretching',
  },
});

created.sessionId; // string, id of the new session
```

Required fields: `name`, `date`, `time`, `phaseId`. All other fields fall
back to sensible defaults (see [`src/payloads.js`](./src/payloads.js)).

- `date` is `YYYY-MM-DD` or `MM/DD/YYYY`.
- `time` is a 12-hour time such as `'6:00 AM'`; the library removes the space
  the API rejects.
- `phaseId` changes when Tridot rebuilds the training plan, so read it from
  `dayDetails` rather than storing it.

Resolves to `{ sessionId, newlyGeneratedId, confirmationMessage, requestType }`.

#### `client.updateSessionTime(sessionId, time)`

Updates the start time of an existing session.

```js
await tridot.updateSessionTime(created.sessionId, '7:00 AM');
```

#### `client.pushWorkout(sessionId, vendorName, location)`

Pushes a session to a connected third-party vendor (e.g. Garmin Connect).
The API answers with an empty success even when the vendor is not connected, so
a resolved promise does not prove the workout arrived.

```js
await tridot.pushWorkout(created.sessionId, 'GARMIN', {
  latitude: 51.90891345474881,
  longitude: 4.487193278384377,
  name: 'HOME',
});
```

`location` is required and must be `{ latitude, longitude, name }`.

#### `client.exportWorkout(sessionId, options?)`

Downloads an exported workout file for a session (the same export the
Tridot web app produces). Resolves to a `BinaryResponse`:

```js
const workout = await tridot.exportWorkout(session.sessionId, {
  fileType: 'FIT',   // 'FIT' | 'MRC' | 'ZWO' | 'ERG', default 'FIT'
  metric: 'PACE',    // 'POWER' | 'HR' | 'PACE',       default 'PACE'
});

await writeFile('workout.fit', Buffer.from(workout.arrayBuffer));
```

`options` (all optional):

| Field                     | Default  | Description                                      |
| ------------------------- | -------- | ------------------------------------------------ |
| `fileType`                | `'FIT'`  | One of `'FIT'`, `'MRC'`, `'ZWO'`, `'ERG'`        |
| `metric`                  | `'PACE'` | Intensity metric: `'POWER'`, `'HR'`, `'PACE'`    |
| `extraTimeBeforeWarmUp`   | `0`      | Minutes added before the warm-up                 |
| `extraTimeBeforeMainSet`  | `0`      | Minutes inserted between warm-up and main set    |
| `extraTimeAfterMainSet`   | `0`      | Minutes appended after the main set              |
| `exportHrForLowIntensity` | `true`   | Include HR targets for low-intensity intervals   |

The three extra times are whole minutes from 0 to 90.

The returned object is `{ arrayBuffer, contentType, contentDisposition }`. The
API may report `application/json` as the content type of a workout file; the
file name in `contentDisposition` carries the real extension.

### Reading the training plan

These methods only read. Dates are `YYYY-MM-DD` or `MM/DD/YYYY`, and weeks run
Monday to Sunday. Results are mostly the API's own objects; the JSDoc types
list their main fields.

| Method                                       | Resolves to                                              |
| -------------------------------------------- | -------------------------------------------------------- |
| `profile.get()`                              | `{ athleteProfile, authToken, coachProfile, userType }`  |
| `schedule.range(from, to)`                   | `{ weeks, ... }`: every week that overlaps the range     |
| `schedule.weekWorkload(date)`                | Planned and completed time for the week of `date`        |
| `season.phases(from, to)`                    | Training phases and gaps that overlap the range          |
| `performance.intensities(conditions)`        | `{ swim, bike, run }` training zones                     |
| `performance.history(sport)`                 | Past assessments for `'swim'`, `'bike'` or `'run'`       |
| `sessions.profile(sessionId)`                | The steps of a swim, bike or run workout                 |
| `sessions.exportPreferences(sessionId)`      | Saved export settings, plus `exportOptions`              |
| `sessions.availability(sessionId)`           | Whether the workout can be downloaded or pushed          |
| `sessions.xp(from, to?)`                     | Experience points; one day when `to` is left out         |
| `devices.list()`                             | Connected devices                                        |

#### Finding the phase for `createSession`

Phase ids change whenever Tridot rebuilds the plan, so look them up when you
need them. A gap between phases has `phaseId: null`.

```js
const [phase] = await tridot.season.phases('2026-07-30', '2026-07-30');

await tridot.createSession({
  name: 'Push day',
  date: '2026-07-30',
  time: '6:00 AM',
  phaseId: phase.phaseId,
});
```

#### Training intensities

All five conditions are required. The API reads `temperature` in the unit of the
athlete's measurement system (°C for metric), whatever `runUnits` says, and
answers with nonsense, such as negative power, when it is wrong. The web app
sends °F for athletes on the standard system.

```js
const zones = await tridot.performance.intensities({
  swimUnits: 'meters',   // 'yards' | 'meters'
  runUnits: 'kms',       // 'miles' | 'kms'
  temperature: 16,
  humidity: 60,          // 0-100
  elevation: 0,
});

zones.bike[3].thenPower; // threshold power, adjusted for those conditions
```

#### Workout steps

`sessions.profile` downloads the ZWO export and parses it. Other session types,
such as strength, cannot be exported and throw.

```js
const { sport, ftp, segments } = await tridot.sessions.profile(sessionId);

for (const { durationSeconds, distance, power, zone, messages } of segments) {
  // bike and run: durationSeconds and power (a fraction of ftp)
  // swim: distance and zone; durationSeconds is often null
}
```

#### Export with the saved settings

```js
const { exportOptions } = await tridot.sessions.exportPreferences(sessionId);
const workout = await tridot.exportWorkout(sessionId, exportOptions);
```

## Lower-level building blocks

The library also exports a handful of primitives in case you need to call
endpoints directly:

```js
import { request, TridotHttpError, buildSessionPayload, parseZwo } from '@flow-js/tridot';
```

- `request(path, options)` — thin wrapper around `fetch` that handles the
  Tridot-specific headers, base URL, and JSON parsing. Sends `FormData`
  bodies as multipart.
- `TridotHttpError` — thrown for any non-2xx response. Has `status`,
  `statusText`, `url`, parsed `body`, and, when Tridot sends them, `code` and
  `serverMessage` (both also in `message`).
- `buildSessionPayload(args)` — constructs the session (with all six empty
  zones, etc.) without sending it. The endpoint expects it wrapped as
  `{ header: { accessToken }, body }`.
- `parseZwo(xml)` — reads a ZWO file you already have, as returned by
  `exportWorkout` with `fileType: 'ZWO'`.

## Upgrading from 1.6

- `createSession` now works: earlier versions sent a request the API always
  rejected.
- `createSession` and `updateSessionTime` accept `'6:00 AM'`, which the API
  rejects as written. Both throw on a date or time they cannot read, including
  24-hour times.
- `createSession` returns `sessionId`. There was no such field before.
- `exportWorkout`: `extraTimeBeforeMainSet` and `extraTimeAfterMainSet` were
  sent in each other's place. If you swapped them to compensate, swap them back.
- `exportWorkout`: the extra times were always minutes, not seconds. Values
  outside 0-90 now throw.
- `dayDetails` throws on a date that is neither `YYYY-MM-DD` nor `MM/DD/YYYY`.

## Development

```bash
npm test
```

Tests use `node:test` and a fake `fetch`, so they need no account. Keep real
tokens, names, ids and coordinates out of test data.

## License

ISC

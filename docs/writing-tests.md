# Writing tests

Conventions for the on-device suite (`src/__tests__`) and the helper unit tests (`src/__unit__`).

## Decide where the test belongs

| It needs… | Put it in | Runs |
|---|---|---|
| The device: Docker, host services, files, the web UI | `src/__tests__/<subsystem>/` | On the device runner (`device-integration-tests.yml`) |
| Only the helper's own logic (parsing, quoting, version maths) | `src/__unit__/*.unit.test.ts` | Everywhere, on every PR (`checks.yml`), and under Stryker |

If a helper has logic worth testing, split it into a pure function (like `parseImageVersion` or `releaseSatisfies`) and unit-test that. The on-device test then only has to check the wiring.

## Say what a test needs, and skip when it isn't there

```ts
describe.skipIf(requireContainer('redis'))('Redis', () => { ... });           // container present
describe.runIf(matchesVersion({ images: { 'my-api': '>=2.0.0' } }))(...);     // version range
it.runIf(process.env.DISRUPTIVE_TESTS === 'true')('restarts the api', ...);   // opt-in for disruptive tests
it('computed in the body', ctx => { requireMatchingVersion({ release: '>=26.01.0.0' }, ctx); ... });
```

A skipped test is honest: it shows up as skipped in the report. Don't `return` early from a test that doesn't apply, because it would be reported as passed.

## Known defects: `it.fails`, guarded by version

```ts
const hasDefect = matchesVersion({ images: { 'my-api': '<2.4.5' } });
(hasDefect ? it.fails : it)('rejects a malformed token with 401', async () => { ... });
```

On affected versions the test is expected to fail, so the run stays green. Once the fix ships, the test starts passing and `it.fails` turns that into a failure, which reminds you to remove the guard. Put the issue link in a comment next to it.

## Wait for things, don't sleep

- `DockerEventsHelper.waitForEvent(...)`: subscribe **before** the action that triggers the event, then `await` it afterwards.
- `DockerHelper.waitForHealthy` / `waitForLogText` and `ShellHelper.waitFor(condition, timeoutMs, intervalMs)` for anything else.
- To check only what happened after a point in time, read logs with `LogParser.parseTimedLines` and filter by `time`.

## Shell commands

- Use `ShellHelper.execOnHost` for anything that lives on the host (`systemctl`, host files, host users). It base64-encodes the command, so `$`, `$(...)` and backticks reach the host unexpanded.
- Pass `timeoutMs` for long commands, rather than wrapping them in your own timers.
- Output up to 64 MB is kept (`ShellHelper.MAX_OUTPUT_BYTES`); Node's default of 1 MB silently truncates large logs.

## Web UI tests

- Get pages from `PageManager.create()`; pass `{ credentials }` when a page needs a login with other rights.
- Use `pages.screenshot('what-it-shows')` at the moments a reviewer would want to see. Wrap the test function in `withScreenshots(...)` to attach its end-of-test screenshot to the result.
- Prefer web-first assertions (`await expect(locator).toBeVisible()`) to fixed waits.

## Logs as assertions

Write a small log matcher per service (`src/helpers/log-matchers/`): pure functions over log text, such as `hasStarted(logs)`, so a test reads as `expect(MyService.hasStarted(logs)).toBe(true)`. Being pure, they're easy to unit-test.

## Before you push

```bash
npm run lint && npm run typecheck && npm run test:unit
npm run test:mutation   # when you changed helper logic: surviving mutants are untested behaviour
npm run docs:api        # when you changed a helper's signature or doc comment
```

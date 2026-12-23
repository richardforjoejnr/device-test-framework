# Device Test Framework

[![Simulated device](https://github.com/richardforjoejnr/device-test-framework/actions/workflows/simulated-device-tests.yml/badge.svg)](https://github.com/richardforjoejnr/device-test-framework/actions/workflows/simulated-device-tests.yml)
[![Checks](https://github.com/richardforjoejnr/device-test-framework/actions/workflows/checks.yml/badge.svg)](https://github.com/richardforjoejnr/device-test-framework/actions/workflows/checks.yml)

A working example of **on-device integration testing**: running an automated test suite *directly on embedded/edge hardware* using GitHub Actions self-hosted runners and a privileged Docker test container.

If your product is a Linux box running a stack of Docker containers, host services, databases, and web UIs, and you've ever asked *"how do I run real integration tests against the actual hardware in CI?"* — this repo is a template answer.

```
                       GitHub Actions (workflow_dispatch / PR)
                                      │
                                      ▼
        ┌──────────────────────── Device (edge hardware) ────────────────────────┐
        │                                                                        │
        │   self-hosted runner ──► test container (node:20-slim, --privileged)   │
        │                             │                                          │
        │        ┌────────────────────┼──────────────────────┐                   │
        │        ▼                    ▼                      ▼                   │
        │   docker.sock          host mounts             nsenter → host          │
        │   (inspect/restart     (/home/device,          (systemctl, hostname,   │
        │    app containers)      /opt/device)            host processes)        │
        │                                                                        │
        │   app containers:  your app services…                                   │
        └────────────────────────────────────────────────────────────────────────┘
                                      │
                                      ▼
                     JUnit results → GitHub checks + artifacts
```

## How it works

1. **The device is the CI runner.** A GitHub Actions self-hosted runner is installed on the device itself ([setup guide](docs/self-hosted-runner.md)). Workflows target it by label.
2. **Tests run in a privileged container on the device.** The workflow starts a `node:20-slim` container with `--privileged --pid=host`, the Docker socket, and the device's app directories mounted. From inside it, tests can:
   - drive the host's Docker daemon (inspect, restart, exec into app containers)
   - read and write files on the host filesystem
   - execute commands in the host's namespaces via `nsenter` (`ShellHelper.execOnHost`)
3. **Vitest runs the suite sequentially** (single worker, generous timeouts, retries) — the right shape for tests that mutate real device state.
4. **Results come back as JUnit XML** → GitHub check annotations + downloadable artifacts.

> ⚠️ **Security note:** the test container intentionally has root-equivalent access to the device. Only install self-hosted runners on lab/test devices you control, keep the repo private if runners are attached, and never expose these runners to workflows from untrusted forks.

## What's inside

### Helpers (`src/helpers/`)

| Helper | What it does |
|---|---|
| `ShellHelper` | Run commands in the test container or **on the host** (via `nsenter`), read/parse files, wait for conditions |
| `DockerHelper` | List/inspect/restart containers, tail logs, wait for healthy state or log text |
| `MongoHelper` | Query a MongoDB container via `docker exec` + `mongosh` — no driver or DB port needed |
| `LogParser` | Parse **JSON logs** (pino/bunyan style) and **plain-text logs**, filter by level/pattern/nested field |
| `test-conditions` | Skip tests cleanly when an optional container isn't on the device (`describe.skipIf(requireContainer('mongo'))`), or when its **version** doesn't apply (`it.runIf(matchesVersion({ images: { 'my-api': '>=2.0.0' } }))`) |
| `DockerEventsHelper` | Wait for container lifecycle/health events (`start`, `health_status: healthy`) from `docker events` instead of polling |
| `RedisHelper` | Read and write Redis through `docker exec` + `redis-cli`, with every argument shell-quoted |

Every helper is listed with its signature in the generated [API reference](docs/API.md).

### Log matchers (`src/helpers/log-matchers/`)

Small, pure functions per service that turn raw log output into domain assertions — write one module per container in your stack (see [the pattern](src/helpers/log-matchers/README.md)):

```ts
const logs = DockerHelper.getLogs(containerId, 1000);
expect(MyService.hasStarted(logs)).toBe(true);
expect(MyService.hasErrors(logs)).toBe(false);
expect(MyService.containsSequence(logs, ['database connected', 'my-service started'])).toBe(true);
```

### Test suites (`src/__tests__/`)

| Suite | Demonstrates |
|---|---|
| `smoke.test.ts` | Environment sanity: we're on the device, the host is reachable, Docker works |
| `docker/` | Container presence & health checks across the whole stack |
| `system/` | Asserting on the host OS (systemd units, disk space) from inside the container |
| `docker/version-gated.test.ts` | Tests that apply only to some versions, plus the `it.fails` pattern for a known defect |
| `docker/container-events.test.ts` | Restart a container and wait for its events (opt-in: `DISRUPTIVE_TESTS=true`) |
| `data/redis.test.ts` | Query Redis on the device through `docker exec`, cleaning up its own keys |
| `web-ui.test.ts` | Playwright tests against any web UI reachable from the device (page objects in `src/support/`), with screenshot evidence |

### Version-gated tests

A lab fleet rarely runs one set of versions. `matchesVersion` reads every running container's version from its image tag (`docker ps`), and optionally a device release version, so a test says which versions it applies to and is **reported as skipped** elsewhere instead of failing or passing for the wrong reason:

```ts
describe.runIf(matchesVersion({ images: { 'my-api': '>=2.0.0 <3.0.0' } }))('API v2', () => { ... });
it.skipIf(!matchesVersion({ release: '>=26.01.0.0' }))('feature added in 26.01', () => { ... });

// A known defect on older versions: green there, and fails once it's fixed, which is the reminder to drop the guard
(matchesVersion({ images: { 'my-api': '<2.4.5' } }) ? it.fails : it)('rejects a malformed token with 401', ...);
```

The release version comes from `DEVICE_RELEASE_VERSION` (e.g. the pipeline that deployed the device), or the `version` field of the JSON file named by `DEVICE_VERSION_FILE`.

### Screenshot evidence

Web UI tests keep screenshots of what they saw: `pages.screenshot('settings-saved')` while the test runs, plus an automatic `end-passed` / `end-failed` one at the end (`withScreenshots`, or the setup file's `afterEach`). Each test and each **retry** gets its own folder under `test-results/screenshots/`, files are numbered in order and never overwritten, and screenshots taken while the test runs are attached to its result via Vitest's `annotate`. A screenshot never fails a test and never pushes it past its timeout. Turn them off with `WEB_UI_SCREENSHOTS=off`, or save lossy WebP instead of PNG (a fraction of the size, for long runs) with `WEB_UI_SCREENSHOT_FORMAT=webp`.

### Playwright 1.66

The web UI layer is on Playwright 1.66 and uses its newer APIs where they help on a device:

- **WebP screenshots** (1.62) for smaller evidence artifacts
- **`AbortSignal` on navigation** (1.62): `goto(path, { signal })` stops waiting the moment a test knows the device is going down, e.g. for a reboot it started
- **Video at a chosen frame rate** (1.64): `WEB_UI_VIDEO=on WEB_UI_VIDEO_FPS=10` records sessions with a device UI you can't watch live, in small files
- **Web-first assertions** throughout the page objects (`toHaveURL` retries instead of reading `page.url()` once), and `load` rather than `networkidle`, which never settles on UIs that poll

Page objects are also unit-tested in a real Chromium against a local page (`src/__unit__/page-objects.unit.test.ts`), so the browser wiring is checked on every PR without a device.

## No device? Run it on GitHub's runners

[simulated-device-tests.yml](.github/workflows/simulated-device-tests.yml) runs the **same suite, unchanged, on every pull request** with no hardware. The GitHub-hosted runner VM plays the device:

- [`sim/setup-host.sh`](sim/setup-host.sh) gives it the device user, `/home/device` and `/opt/device` (with a version manifest), and starts [a small container stack](sim/docker-compose.yml): a web UI behind HTTP Basic Auth, a versioned app service with a health check, and Redis.
- [`sim/run-tests.sh`](sim/run-tests.sh) runs the tests the way the device workflow does: a privileged container with the Docker socket, `--pid=host` so `nsenter` reaches the "device", and its directories mounted (using the Playwright image, so the browsers are already there).
- Disruptive tests (container restarts) run too, since the runner is thrown away afterwards.

Locally on Linux: `WEB_UI_USERNAME=admin WEB_UI_PASSWORD=secret npm run sim:up`, then `WEB_UI_URL=http://127.0.0.1:8080 npm run test:sim`, and `npm run sim:down`. Set `WEB_UI_PORT` if 8080 is taken.

## Quality of the framework itself

The helpers are code too, so they're tested off the device on every PR ([checks.yml](.github/workflows/checks.yml)):

| Check | Command |
|---|---|
| Lint (ESLint + typescript-eslint) | `npm run lint` |
| Typecheck (strict) | `npm run typecheck` |
| Unit tests for the helpers (no device needed) | `npm run test:unit` / `npm run test:unit:coverage` |
| **Mutation testing** (Stryker): do the unit tests actually catch broken logic? Build fails below 80% | `npm run test:mutation` → `reports/mutation/mutation.html` |
| API reference is up to date | `npm run docs:api` |
| Workflow lint (actionlint + shellcheck) | `actionlint` |

Coverage says a line ran; the mutation score says a test would **notice** if that line were wrong. Stryker runs incrementally in CI, so a PR only re-tests the mutants its change touches.

## Getting started

1. Install a self-hosted runner on the device — see [docs/self-hosted-runner.md](docs/self-hosted-runner.md)
2. Adjust `src/constants/device-paths.ts` and the workflow volume mounts to match your device's filesystem
3. Point the helpers and example tests at your own container names and file paths
4. Push, then run the **Device Integration Tests** workflow from the Actions tab (it needs your device runner, so it only runs when started by hand)

To iterate locally on the device itself, clone the repo there and run `npm install && npm run test:smoke` directly. `ShellHelper.execOnHost` notices it isn't in a container and runs host commands directly (with `sudo -n` when root is needed).

See [docs/writing-tests.md](docs/writing-tests.md) for conventions, and [docs/ci-patterns.md](docs/ci-patterns.md) for sharing lab devices between pipelines.

## Key design decisions

- **Tests run ON the device, not against it over the network.** No SSH plumbing inside tests, no flaky network assertions — helpers call `docker`/`mongosh`/`nsenter` directly.
- **Sequential execution** (one worker, no file parallelism) because tests restart real containers and mutate real state.
- **Conditional execution over branching test code** — container-presence guards keep one suite valid across devices with different container sets.
- **Log-based assertions** for services without rich APIs: parse structured logs into domain predicates rather than grepping in every test.
- **Everything injected via env** (`.env` locally, secrets/vars in Actions) — no credentials in the repo.
- **Skipped, not passed.** Tests that don't apply to a device (missing container, other version) are reported as skipped, so the report shows what was really covered.
- **Evidence never breaks a test.** Screenshots and diagnostics are best-effort and time-boxed; only assertions fail tests.
- **The framework is tested too:** unit tests plus mutation testing for the helpers' logic, on GitHub-hosted runners, so the device runners only run device tests.

## Repository layout

```
├── .github/workflows/      # On-device pipeline + off-device checks (lint, unit, mutation)
├── docs/                   # Runner setup, writing tests, CI patterns, generated API reference
├── scripts/                # API docs generator, mutation score summary
├── sim/                    # Simulated device for GitHub-hosted runners (container stack + scripts)
└── src/
    ├── __tests__/          # On-device test suites by subsystem (+ screenshot setup file)
    ├── __unit__/           # Unit tests for the helpers (run anywhere)
    ├── constants/          # Device filesystem paths
    ├── helpers/            # Shell/Docker/DB helpers + log matchers
    ├── support/            # Playwright page objects & browser setup
    └── types/              # Shared types
```

## Adapting this to your product

Everything product-specific in this repo is a **placeholder**: the paths under `/home/device` and the example container checks. The pattern — device as runner, privileged test container, helper layer, log matchers — is the part meant to be reused.

## License

[MIT](LICENSE)

# Device Test Framework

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
        │   app containers:  local-api ▪ mqtt-broker ▪ certificate-manager ▪ …   │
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
3. **Vitest runs the suite sequentially** (single fork, generous timeouts, retries) — the right shape for tests that mutate real device state.
4. **Results come back as JUnit XML** → GitHub check annotations + downloadable artifacts.

> ⚠️ **Security note:** the test container intentionally has root-equivalent access to the device. Only install self-hosted runners on lab/test devices you control, keep the repo private if runners are attached, and never expose these runners to workflows from untrusted forks.

## What's inside

### Helpers (`src/helpers/`)

| Helper | What it does |
|---|---|
| `ShellHelper` | Run commands in the test container or **on the host** (via `nsenter`), read/parse files, wait for conditions |
| `DockerHelper` | List/inspect/restart containers, tail logs, wait for healthy state or log text |
| `SQLiteHelper` | Query/mutate SQLite databases used by on-device apps |
| `MongoHelper` | Query MongoDB via `docker exec` + `mongosh` — no driver or DB port needed |
| `LogParser` | Parse **JSON logs** (pino/bunyan style) and **plain-text logs**, filter by level/pattern/nested field |
| `test-conditions` | Skip/run tests based on container presence or component/bundle versions (`describe.runIf(matchesVersion({...}))`) |

### Log matchers (`src/helpers/log-matchers/`)

Small, pure functions per service that turn raw log output into domain assertions:

```ts
const logs = DockerHelper.getLogs(localApiContainerId, 1000);
expect(LocalApi.isDatabaseConnected(logs)).toBe(true);
expect(LocalApi.containsSequence(logs, [
  'database connected',
  'Client connected to broker',
  'Server listening at https://',
])).toBe(true);
```

### Test suites (`src/__tests__/`)

| Suite | Demonstrates |
|---|---|
| `smoke.test.ts` | Environment sanity + verifying running containers match the released bundle manifest |
| `docker/` | Container presence & health checks |
| `config/` | Validating on-device configuration files |
| `system/` | Asserting on the host OS (systemd units, disk space) from inside the container |
| `mqtt/` | Probing a Mosquitto broker's live `$SYS` counters and logs |
| `mongo/` | Asserting on application state stored in an on-device database |
| `local-api/` | REST service lifecycle: restart, startup sequence, TLS/certificate behaviour — organised by service version (`v1/`, `v2/`, `any/`) |
| `web-ui.test.ts` | Playwright tests against any web UI reachable from the device (page objects in `src/support/`) |

### Version-gated tests

Devices in a lab run different software versions. Tests declare what they need and skip cleanly otherwise:

```ts
describe.runIf(matchesVersion({ localApi: '>=1.0.0 <2.0.0' }))('Local API v1', () => { ... });
it.skipIf(!matchesVersion({ bundle: '>=26.01.0.0' }))('cert rotation', () => { ... });
```

Component versions are read from running image tags; the bundle version from the device's manifest. See [docs/version-conditions.md](docs/version-conditions.md).

### Deploy-then-test pipeline (`.github/workflows/deploy-and-test.yml`)

The second workflow shows a full loop: authenticate to a cloud API → trigger a software rollout to the device → poll the deployment workflow until it completes → run the test suite against the freshly deployed version. The cloud API clients in `src/utils/` (`cloud-auth`, `deployment-api`, `github-api`) are thin `fetch` wrappers — swap them for your own deployment mechanism.

## Getting started

### On the device (CI mode)

1. Install a self-hosted runner on the device — see [docs/self-hosted-runner.md](docs/self-hosted-runner.md)
2. Adjust `src/constants/device-paths.ts` and the workflow volume mounts to match your device's filesystem
3. Adjust container names (`local-api`, `mqtt-broker`, ...) in tests to match your stack
4. Push, then run the **Device Integration Tests** workflow

### From your laptop (remote mode)

No runner needed — `scripts/run-remote-tests.sh` builds locally, syncs the suite to the device over SSH, and runs it there in the same privileged container:

```bash
cp .env.example .env   # fill in DEVICE_SSH_* values
npm install
npm run remote:smoke   # or npm run remote / remote:test
```

### Ad-hoc commands against the device

```bash
scripts/device-ssh.sh "docker ps"
```

## Key design decisions

- **Tests run ON the device, not against it over the network.** No SSH plumbing inside tests, no flaky network assertions — helpers call `docker`/`sqlite3`/`nsenter` directly.
- **Sequential execution** (`singleFork: true`) because tests restart real containers and mutate real state.
- **Conditional execution over branching test code** — version/container guards keep one suite valid across a heterogeneous device fleet.
- **Log-based assertions** for services without rich APIs: parse structured logs into domain predicates rather than grepping in every test.
- **Everything injected via env** (`.env` locally, secrets/vars in Actions) — no credentials in the repo.

## Repository layout

```
├── .github/workflows/      # On-device CI + deploy-then-test pipelines
├── docs/                   # Runner setup, version-gating guide
├── scripts/                # Remote execution over SSH
└── src/
    ├── __tests__/          # Test suites by subsystem
    ├── cli/                # deploy-and-wait CLI (used by deploy workflow)
    ├── constants/          # Device filesystem paths
    ├── helpers/            # Shell/Docker/DB helpers + log matchers
    ├── support/            # Playwright page objects & browser setup
    ├── types/              # Shared types
    └── utils/              # Cloud/deployment/GitHub API clients, bundle verification
```

## Adapting this to your product

Everything product-specific in this repo is a **placeholder**: paths under `/home/device`, container names like `local-api` and `mqtt-broker`, the `manifests/<version>/core.json` bundle format, the cloud deployment API. The pattern — device as runner, privileged test container, helper layer, version-gated suites — is the part meant to be reused.

## License

[MIT](LICENSE)

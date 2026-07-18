# Writing version-scoped tests

Some tests only make sense for a specific version of a component (local-api 1.x vs 2.x), or a specific bundle release (cert rotation was added in `26.01.x.x`).

---

```ts
import { describe, it, expect } from 'vitest';
import { matchesVersion } from '../../../helpers';

// Whole describe block, to local-api 1.x:
describe.runIf(matchesVersion({ localApi: '>=1.0.0 <2.0.0' }))('Local API v1', () => {
  it('does v1 thing', () => { /* ... */ });
});

// Single test, to bundle 26.01.x.x and above:
it.runIf(matchesVersion({ bundle: '>=26.01.0.0' }))('cert rotation flow', () => { /* ... */ });
```

---

## How it works

`matchesVersion(constraints)` reads two sources of truth on the device:

| Source | What it tells us |
|---|---|
| `docker ps` image tags (e.g. `myorg/local-api:v1.6.0`) | Per-component versions: `localApi`, `mqttBroker`, `deviceManager`, `certificateManager` |
| `/home/device/device-apps/current/manifest.json` | Bundle version (e.g. `26.01.1.0`) |

Both reads are cached for the duration of the test run.

- **Component versions** use semver (`>=1.6.0`, `^2.0.0`, `<2.0.0`, `1.6.x`).
- **Bundle versions** are 4-part numeric (`26.01.1.0`) so they use a custom comparator. Operators supported: `>=`, `<=`, `>`, `<`, `=`, joined by whitespace.

A constraint on a **missing** component returns `false`, so guarded tests don't run on a device where the component isn't installed.

---

## Folder convention

Tests live under `src/__tests__/<area>/<version-scope>/`:

```
src/__tests__/
├── smoke.test.ts                 ← any version
├── config/                        ← any
├── docker/                        ← any
├── mongo/                         ← any
├── system/                        ← any
├── mqtt/                          ← any
├── local-api/
│   ├── any/                       ← works on every local-api version
│   ├── v1/                        ← local-api 1.x only
│   └── v2/                        ← local-api 2.x and above
└── mqtt-broker/
    ├── any/
    └── v2.4-plus/                 ← mqtt-broker 2.4.x and above
```

Inside `v1/`, `v2/`, `v2.4-plus/`, `26.01.0.0/` etc., **every `describe` must guard with `describe.runIf(matchesVersion({...}))`** that matches the folder. The folder name is just a hint to humans — vitest still runs every file it finds, so the runtime guard is what actually skips.

Each area folder has a `README.md` listing the constraint to use.

---

## API reference

### `matchesVersion(constraints): boolean`

Returns `true` only if all listed constraints are satisfied. Pass to vitest's `runIf` / `skipIf`.

```ts
matchesVersion({
  bundle?: string,                      // 4-part: '>=26.01.0.0', '<26.02.0.0'
  localApi?: string,                    // semver: '>=1.6.0', '^2.0.0', '<2.0.0'
  mqttBroker?: string,                  // semver
  deviceManager?: string,               // semver
  certificateManager?: string,          // semver
})
```

### `requireMatchingVersion(constraints, ctx?)`

For use inside a test body when the constraint is dynamic. Skips the test (via `ctx.skip()`) if the constraint isn't met. Prefer `it.runIf(matchesVersion(...))` for static constraints — vitest reports those as skipped properly without entering the test body.

```ts
it('does the v2 thing', (ctx) => {
  requireMatchingVersion({ localApi: '>=2.0.0' }, ctx);
  // ...
});
```

### `getComponentVersion(imageName): string | null`

Returns the running version of a single image, or `null` if the container isn't running. Useful for debugging or branching on version inside a test.

```ts
const v = getComponentVersion('local-api'); // '1.6.0' | null
```

### `getBundleVersion(): string | null`

Returns the bundle version from the device's manifest (e.g. `'26.01.1.0'`).

---

## Local API examples

### Test that runs only on local-api 1.x

```ts
// src/__tests__/local-api/v1/restore.test.ts
import { describe, it, expect } from 'vitest';
import { matchesVersion, DockerHelper, LocalApi } from '../../../helpers';

describe.runIf(matchesVersion({ localApi: '>=1.0.0 <2.0.0' }))('Local API v1 — startup sequence', () => {
  it('completes the v1 startup sequence on restart', async () => {
    // v1-specific log lines: "Starting v1 init", etc.
    // ...
  });
});
```

### Test that runs only on local-api 2.x and above

```ts
// src/__tests__/local-api/v2/tls-rotation.test.ts
import { describe, it, expect } from 'vitest';
import { matchesVersion } from '../../../helpers';

describe.runIf(matchesVersion({ localApi: '>=2.0.0' }))('Local API v2 — TLS rotation', () => {
  it('rotates the TLS certificate via the v2 endpoint', () => {
    // v2-only endpoint
  });
});
```

### Test that runs on any local-api version

No guard needed — just put the file in `local-api/any/`:

```ts
// src/__tests__/local-api/any/connectivity.test.ts
import { describe, it, expect } from 'vitest';
import { DockerHelper } from '../../../helpers';

describe('Local API connectivity', () => {
  it('publishes its heartbeat', () => {
    // checks heartbeat regardless of v1 or v2
  });
});
```

### Skipping just one test inside a mixed file

```ts
describe('Local API', () => {
  it('common assertion', () => { /* ... */ });

  it.skipIf(!matchesVersion({ localApi: '>=2.0.0' }))('v2-only behaviour', () => {
    // ...
  });
});
```

---

## Bundle version examples

Bundle versions are 4-part (`year.month.patch.build`), e.g. `25.11.0.0`, `26.01.1.0`, `26.02.0.0`.

### Cert rotation tests — only on bundles `26.01.0.0` and above

```ts
// src/__tests__/bundle/26.01.0.0/cert-rotation.test.ts (folder name = lowest matching bundle)
import { describe, it, expect } from 'vitest';
import { matchesVersion } from '../../../helpers';

describe.runIf(matchesVersion({ bundle: '>=26.01.0.0' }))('Bundle 26.01+ — cert rotation', () => {
  it('rotates the device certificate end-to-end', () => {
    // Cert rotation was added in bundle 26.01.1.0.
  });
});
```

### Tests for a closed bundle range

A regression-prone behaviour that exists only between two bundle versions:

```ts
describe.runIf(matchesVersion({ bundle: '>=26.01.0.0 <26.02.0.0' }))('26.01.x quirks', () => {
  it('reproduces the 26.01.x specific bug', () => { /* ... */ });
});
```

### Combining bundle and component constraints

The 26.01.1.0 bundle ships `local-api_v1.6.0`. A test for `local-api` cert rotation that requires both:

```ts
describe.runIf(
  matchesVersion({ bundle: '>=26.01.1.0', localApi: '>=1.6.0' })
)('Cert rotation (bundle 26.01.1.0 + local-api 1.6.0)', () => {
  // ...
});
```

### Bundle version as a feature gate, not a hard requirement

If your test only really needs `local-api 1.6.0+`, prefer the component constraint over the bundle one. The bundle version is a convenient shorthand when a feature spans multiple components, but a component constraint is more precise:

```ts
// Better — directly says what the test needs:
describe.runIf(matchesVersion({ localApi: '>=1.6.0' }))('cert rotation', () => { /* ... */ });

// Less precise — also passes for unrelated bundle changes:
describe.runIf(matchesVersion({ bundle: '>=26.01.0.0' }))('cert rotation', () => { /* ... */ });
```

---

## Common patterns

### "Run only on bundle X" → 4-part numeric range

```ts
matchesVersion({ bundle: '>=26.01.0.0 <26.02.0.0' })
```

### "Run on the latest stable bundle and above"

```ts
matchesVersion({ bundle: '>=26.02.0.0' })
```

### "Skip on beta bundles"

Bundle pre-release suffixes (`25.11.0.0-beta`) aren't part of the 4-part comparator. If you need to exclude them, check via `getBundleVersion()` directly:

```ts
import { getBundleVersion } from '../../../helpers';

const isBeta = getBundleVersion()?.includes('-') ?? false;

describe.skipIf(isBeta)('production-only test', () => { /* ... */ });
```

### "Run only if mqtt-broker supports cert rotation"

MQTT broker 2.4 introduced cert rotation:

```ts
matchesVersion({ mqttBroker: '>=2.4.0' })
```

### "Skip when local-api is missing entirely"

A constraint on a component that isn't installed returns `false`, so this is automatic:

```ts
// Tests under any local-api folder, guarded with:
describe.runIf(matchesVersion({ localApi: '>=1.0.0' }))('Local API tests', () => { /* ... */ });
// → skipped on a device without local-api
```

---

## Adding a new component to the framework

When a new container ships in a bundle (say `telemetry-agent`) and you want tests to gate on its version:

1. Open `src/helpers/test-conditions.helper.ts`.
2. Add the entry to `KNOWN_COMPONENTS`:

   ```ts
   const KNOWN_COMPONENTS = {
     localApi: 'local-api',
     // ...
     telemetryAgent: 'telemetry-agent',  // NEW
   } as const;
   ```

3. Add the field to the `VersionConstraints` interface (a few lines below).
4. Tests can now use `matchesVersion({ telemetryAgent: '>=1.0.0' })`.

No code change needed if the container is already running with a tagged image — `loadComponentVersions()` picks it up automatically from `docker ps`.

---

## Troubleshooting

### "My test runs on the wrong version"

Most likely the `describe.runIf` guard is missing, or the folder name doesn't match the constraint inside the file. Fix by adding the matching `describe.runIf`.

### "Constraint always evaluates to `false`"

- Is the container actually running? `getComponentVersion('local-api')` returns `null` if not. `matchesVersion({ localApi: '...' })` then always returns `false`.
- Is the image tag missing the version? `myorg/local-api:latest` won't parse. Check `docker ps --format '{{.Image}}'`.
- For 2-part versions (`v1.1`): handled — coerced to `1.1.0` automatically.

### "I want to know what versions the test runner sees"

Print them at the start of a test or in `beforeAll`:

```ts
import { getBundleVersion, getComponentVersion } from '../../../helpers';

beforeAll(() => {
  console.log('bundle:', getBundleVersion());
  console.log('local-api:', getComponentVersion('local-api'));
  console.log('mqtt-broker:', getComponentVersion('mqtt-broker'));
});
```

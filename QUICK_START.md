# Quick Start Guide

Run your first on-device integration tests in 5 minutes.

### Step 1: Verify Prerequisites

On the device (or via `scripts/device-ssh.sh`):

```bash
hostname          # Should show device hostname
docker ps         # Should list running app containers
node --version    # Should show v20.x.x
sqlite3 --version # Should show SQLite version
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Run Smoke Tests

```bash
npm run test:smoke
```

Expected output:

```
✓ src/__tests__/smoke.test.ts
  ✓ Smoke Tests
    ✓ should be running on a device
    ✓ should be able to list Docker containers
    ✓ should read device manifest and verify version
    ...
```

### Step 4: Run Everything

```bash
npm test
```

## Writing Your First Test

### Check a file exists on the device

```typescript
// src/__tests__/my-first.test.ts
import { describe, it, expect } from 'vitest';
import { ShellHelper } from '../helpers';
import { CONFIG_PATH } from '../constants';

describe('My First Test', () => {
  it('should find config file', () => {
    expect(ShellHelper.fileExists(CONFIG_PATH)).toBe(true);
  });
});
```

### Check a Docker container

```typescript
import { describe, it, expect } from 'vitest';
import { DockerHelper } from '../helpers';

describe('My Container Test', () => {
  it('should find certificate-manager', () => {
    const container = DockerHelper.findContainer('certificate-manager');

    expect(container).toBeTruthy();
    expect(container?.status).toContain('Up');
  });
});
```

### Wait for a container to be ready

```typescript
it('should wait for container', async () => {
  const container = DockerHelper.findContainer('my-container');
  await DockerHelper.waitForHealthy(container!.id, 30000);
  expect(DockerHelper.isHealthy(container!.id)).toBe(true);
});
```

### Check logs for a specific message

```typescript
it('should have startup message', async () => {
  const container = DockerHelper.findContainer('my-container');
  await DockerHelper.waitForLogText(container!.id, 'Server started', 30000);
});
```

## Which shell method do I use?

- `ShellHelper.exec()` — runs **inside the test container**: docker CLI, file ops on mounted paths, standard utilities
- `ShellHelper.execOnHost()` — runs **on the host** via nsenter: `systemctl`, `hostname`, host-only tools and files

```typescript
// ❌ WRONG - systemctl isn't in the test container
ShellHelper.exec('systemctl is-active docker');

// ✅ CORRECT
ShellHelper.execOnHost('systemctl is-active docker');
```

## Debugging

```bash
npm test -- restore.test.ts        # one file
npm test -- -t "should have"       # by test name
npm run test:watch                 # watch mode
npm run test:ui                    # Vitest browser UI
```

## Troubleshooting

- **Tests timeout** → raise the per-test timeout: `it('slow', async () => {...}, 90000)`
- **Permission denied** → the container must run with `--privileged` and the mounts shown in the workflow
- **Container not found** → check names: `docker ps --format "{{.Names}}"` and adjust the pattern

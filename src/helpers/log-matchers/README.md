# Log Matchers

Pure functions that turn raw log output into domain assertions. One module per service, so tests read like specifications instead of regex soup.

## The pattern

Instead of scattering string matching through your tests:

```typescript
// ❌ every test re-encodes the service's log vocabulary
const logs = DockerHelper.getLogs(containerId, 1000);
expect(logs).toContain('my-service started');
expect(/listening on port \d+/.test(logs)).toBe(true);
```

...encode that vocabulary once in a matcher module:

```typescript
// ✅ src/helpers/log-matchers/my-service.ts
import { LogParser } from '../log-parser.helper';

export function hasStarted(logs: string): boolean {
  return LogParser.count(logs, 'my-service started') > 0;
}

export function getListeningPorts(logs: string): string[] {
  return LogParser.findMatches(logs, /listening on port (\d+)/)
    .map(entry => entry.raw.match(/port (\d+)/)?.[1])
    .filter((port): port is string => port !== undefined);
}

export { getErrors, hasErrors, containsSequence, getSequence } from './base';
```

...and tests become declarative:

```typescript
import { DockerHelper, MyService } from '../helpers';

const logs = DockerHelper.getLogs(containerId, 1000);
expect(MyService.hasStarted(logs)).toBe(true);
expect(MyService.hasErrors(logs)).toBe(false);
expect(MyService.containsSequence(logs, [
  'database connected',
  'my-service started',
])).toBe(true);
```

## Design rules

1. **Pure functions** — take a `logs: string`, return a value. No I/O inside matchers; fetching logs is the test's job (via `DockerHelper.getLogs`).
2. **One module per service** — matchers encode that service's log vocabulary in one place. When a log message changes, you fix one file, not twenty tests.
3. **Build on `LogParser`** — `LogParser.parse` handles both JSON-formatted and plain-text logs, so matchers work regardless of the service's log format.
4. **Common helpers come from `base.ts`** — `getErrors`, `hasErrors`, `containsSequence`, `getSequence` are shared; re-export them rather than duplicating.

## Adding a matcher

1. Create `log-matchers/my-service.ts` (as above)
2. Export it from `log-matchers/index.ts`:

```typescript
import * as MyService from './my-service';
export { MyService, /* ... */ };
```

3. Use it in tests: `expect(MyService.hasStarted(logs)).toBe(true);`

# Log Matchers

Pure functions that turn raw log output into domain assertions. One module per service, so tests read like specifications instead of regex soup.

## Structure

```
log-matchers/
├── base.ts                   # Shared utilities (getErrors, containsSequence, ...)
├── local-api.ts              # local-api container log functions
├── mqtt-broker.ts            # Mosquitto broker log functions
├── certificate-manager.ts    # certificate-manager container log functions
└── index.ts                  # Exports
```

## Usage

```typescript
import { DockerHelper, LocalApi, MqttBroker } from '../helpers';

const logs = DockerHelper.getLogs(localApiContainerId, 1000);

// Domain-level assertions instead of raw string matching
expect(LocalApi.isDatabaseConnected(logs)).toBe(true);
expect(LocalApi.isMqttConnected(logs)).toBe(true);
expect(LocalApi.hasErrors(logs)).toBe(false);

// Ordered startup sequence
expect(LocalApi.containsSequence(logs, [
  'database connected',
  'Client connected to broker',
  'Server listening at https://',
])).toBe(true);
```

## Design rules

1. **Pure functions** — take a `logs: string`, return a value. No I/O inside matchers; fetching logs is the test's job (via `DockerHelper.getLogs`).
2. **One module per service** — matchers encode that service's log vocabulary in one place. When a log message changes, you fix one file, not twenty tests.
3. **Build on `LogParser`** — `LogParser.parse` handles both JSON-formatted and plain-text logs, so matchers work regardless of the service's log format.
4. **Common helpers come from `base.ts`** — `getErrors`, `hasErrors`, `containsSequence`, `getSequence` are shared; re-export them rather than duplicating.

## Adding a matcher for a new service

1. Create `log-matchers/my-service.ts`:

```typescript
import { LogParser } from '../log-parser.helper';

export function hasStarted(logs: string): boolean {
  return LogParser.count(logs, 'my-service started') > 0;
}

export { getErrors, hasErrors, containsSequence, getSequence } from './base';
```

2. Export it from `log-matchers/index.ts`:

```typescript
import * as MyService from './my-service';
export { MyService, /* ... */ };
```

3. Use it in tests: `expect(MyService.hasStarted(logs)).toBe(true);`

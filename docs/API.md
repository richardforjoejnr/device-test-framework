# API reference

Generated from the TypeScript source by `npm run docs:api`; do not edit by hand.
Each entry point lists its functions, constants and types, then its classes and namespaces. Descriptions are the
first paragraph of the export's doc comment. For what to use when, see [the README](../README.md).

## Entry points

- [`helpers`](#helpers)
- [`support`](#support)
- [`constants`](#constants)

## helpers

Source: `src/helpers/index.ts`

| Export | Description |
|---|---|
| `checkContainer(containerNamePattern: string): ContainerCondition` | Check if a container exists on the device |
| `clearContainerCache(): void` | Clear the container cache (useful for testing) |
| `clearVersionCache(): void` | Clear the cached versions (useful for testing) |
| `compareVersions(v1: string, v2: string): number` | Compare dotted numeric versions of any length: -1, 0 or 1 |
| `DEVICE_RELEASE_VERSION_ENV: 'DEVICE_RELEASE_VERSION'` | Env var that pins the device's release version (e.g. set by the pipeline that deployed it) |
| `DEVICE_VERSION_FILE_ENV: 'DEVICE_VERSION_FILE'` | Env var naming a JSON file on the device with a `version` field, read when the release isn't pinned |
| `DockerEvent` (type) | One Docker daemon event after JSON parsing. Mirrors the shape produced by `docker events --format '{{json .}}'`, see https://docs.docker.com/reference/cli/docker/system/events/ |
| `getComponentVersion(imageName: string): string \| null` | The running version of one container image (name without registry or tag), or null when it isn't running or its tag isn't a version. Cached per test run; clear with `clearVersionCache()`. |
| `getReleaseVersion(): string \| null` | The device release version: `DEVICE_RELEASE_VERSION` when set, otherwise the `version` field of the JSON file named by `DEVICE_VERSION_FILE` (read on the host). Null when neither gives one. Cached per test run. |
| `matchesVersion(constraints: VersionConstraints): boolean` | Whether the device satisfies ALL the given version constraints. Pass the result to vitest's `it.runIf` / `it.skipIf` / `describe.runIf`, so tests that don't apply are reported as skipped. |
| `parseImageVersion(image: string): { name: string; version: string; } \| null` | The version in a container image reference, or null when its tag isn't a version. `registry.example.com/team/my-api:v2.4.0@sha256:…` -&gt; `{ name: 'my-api', version: '2.4.0' }`. Two-part versions are coerced (`1.1` -&gt; `1.1.0`); build tags such as `pr-175_5f345ce` or `latest` give null. |
| `releaseSatisfies(version: string, range: string): boolean` | Whether a dotted numeric version satisfies a range of whitespace-joined clauses, each with &gt;=, &lt;=, &gt;, &lt; or =. |
| `requireContainer(containerNamePattern: string): boolean` | Check if a container does NOT exist (for use with describe.skipIf) |
| `requireMatchingVersion(constraints: VersionConstraints, testContext?: { skip: () => void; }): void` | In-test guard for constraints worked out inside the test body: skips the current test when they aren't met. For static constraints prefer `it.runIf(matchesVersion({...}))`. |
| `TimedLogLine` (type) | A pino log line: when it was logged (ms since the epoch) and its message |
| `VersionConstraints` (type) | What a test needs: semver ranges per container image and/or a range on the device release version |
| `WaitForEventOptions` (type) | Which container event to wait for, and for how long |

### `DockerEventsHelper` (class)

Push-based alternative to DockerHelper.waitForHealthy / waitForRunning. Only covers lifecycle and health events; `docker events` doesn't carry log output, so waitForLogText stays polling-based.

Source: [`src/helpers/docker-events.helper.ts`](../src/helpers/docker-events.helper.ts#L62)

| Member | Description |
|---|---|
| `static waitForEvent(opts: WaitForEventOptions): Promise<DockerEvent>` | Wait for the first matching event on a container. |

### `DockerHelper` (class)

DockerHelper - Utility for interacting with Docker containers

Source: [`src/helpers/docker.helper.ts`](../src/helpers/docker.helper.ts#L7)

| Member | Description |
|---|---|
| `static getContainers(): ContainerInfo[]` | Get list of all running containers |
| `static getAllContainers(): ContainerInfo[]` | Get all containers including stopped ones |
| `static findContainer(namePattern: string): ContainerInfo \| null` | Find a container by name pattern |
| `static getContainer(containerId: string): ContainerInfo \| null` | Get container by exact ID |
| `static getLogs(containerId: string, lines?: number, follow?: boolean): string` | Get container logs |
| `static getLogsSince(containerId: string, since: string): string` | Get logs since a specific time |
| `static restart(containerId: string): void` | Restart a container |
| `static stop(containerId: string, timeout?: number): void` | Stop a container |
| `static start(containerId: string): void` | Start a container |
| `static isRunning(containerId: string): boolean` | Check if container is running |
| `static isHealthy(containerId: string): boolean` | Check if container is healthy (via health check) |
| `static inspect<T = any>(containerId: string): T` | Get container inspect details |
| `static exec(containerId: string, command: string): string` | Execute a command inside a container |
| `static waitForHealthy(containerId: string, timeoutMs?: number): Promise<void>` | Wait for container to be healthy |
| `static waitForLogText(containerId: string, text: string, timeoutMs?: number): Promise<void>` | Wait for specific text to appear in container logs |
| `static getUptime(containerId: string): number` | Get container uptime in seconds |

### `LogMatcherBase` (namespace)

| Export | Description |
|---|---|
| `containsSequence(logs: string, patterns: (string \| RegExp)[]): boolean` | Check if logs contain a sequence of patterns in order |
| `getErrors(logs: string): LogEntry[]` | Get error logs |
| `getSequence(logs: string, patterns: (string \| RegExp)[]): LogEntry[]` | Get the log entries that match a sequence of patterns |
| `getTimeRange(logs: string): { start: number; end: number; } \| null` | Get log time range |
| `hasErrors(logs: string): boolean` | Check if logs contain errors |

### `LogParser` (class)

LogParser - Utility for parsing and analyzing logs

Source: [`src/helpers/log-parser.helper.ts`](../src/helpers/log-parser.helper.ts#L19)

| Member | Description |
|---|---|
| `static parse(logs: string): LogEntry[]` | Parse logs, auto-detecting JSON vs plain-text per line |
| `static parseJsonLogs(logs: string): LogEntry[]` | Parse JSON-formatted logs (one JSON object per line) Lines that fail to parse as JSON fall back to text parsing. |
| `static parseTimedLines(logs: string): TimedLogLine[]` | The JSON lines of a pino-style log as { time, msg }, skipping lines that aren't JSON or have no `time`. Use it to look only at recent lines, e.g. `parseTimedLines(logs).filter(l =&gt; l.time &gt; startedAt)`. |
| `static parseTextLogs(logs: string): LogEntry[]` | Parse plain-text logs |
| `static findMatches(logs: string, pattern: string \| RegExp): LogEntry[]` | Find log entries matching a pattern |
| `static containsAll(logs: string, patterns: string[]): boolean` | Check if logs contain all expected patterns |
| `static containsAny(logs: string, patterns: string[]): boolean` | Check if logs contain any of the patterns |
| `static findFirst(logs: string, pattern: string \| RegExp): LogEntry \| null` | Find first occurrence of a pattern |
| `static findLast(logs: string, pattern: string \| RegExp): LogEntry \| null` | Find last occurrence of a pattern |
| `static getByLevel(logs: string, level: string): LogEntry[]` | Get entries filtered by log level |
| `static getByComponent(logs: string, component: string): LogEntry[]` | Get entries filtered by component |
| `static count(logs: string, pattern: string \| RegExp): number` | Count occurrences of a pattern |
| `static getErrors(logs: string): LogEntry[]` | Get error entries |
| `static hasErrors(logs: string): boolean` | Check if logs contain any errors |
| `static extract(logs: string, pattern: RegExp): Record<string, string>[]` | Extract structured data from logs matching a pattern |
| `static getTimeRange(logs: string): { start: number; end: number; } \| null` | Get time range of logs |
| `static findByField(logs: string, path: string, value?: any): LogEntry[]` | Find log entries where a nested field matches a value Supports dot notation for nested paths (e.g., 'payload.sensorId') |
| `static findLastByField(logs: string, path: string, value?: any): LogEntry \| null` | Get the last log entry where a nested field matches a value |
| `static extractFieldValues(logs: string, path: string): any[]` | Extract values from a nested field across all log entries |

### `MongoHelper` (class)

MongoHelper - Utility for querying MongoDB on the device

Source: [`src/helpers/mongo.helper.ts`](../src/helpers/mongo.helper.ts#L11)

| Member | Description |
|---|---|
| `static eval(script: string, options?: { container?: string; db?: string; }): string` | Run a JavaScript expression through mongosh and return raw output |
| `static evalJson<T = any>(script: string, options?: { container?: string; db?: string; }): T` | Run a query and parse the result as JSON. Wraps the script in EJSON.stringify so mongosh emits valid JSON. |
| `static ping(options?: { container?: string; db?: string; }): boolean` | Test the MongoDB connection |
| `static getCollections(options?: { container?: string; db?: string; }): string[]` | List collection names in the database |
| `static count(collection: string, filter?: Record<string, any>, options?: { container?: string; db?: string; }): number` | Count documents in a collection |
| `static find<T = any>(collection: string, filter?: Record<string, any>, limit?: number, options?: { container?: string; db?: string; }): T[]` | Find documents in a collection |
| `static findOne<T = any>(collection: string, filter?: Record<string, any>, options?: { container?: string; db?: string; }): T \| null` | Find a single document |
| `static deleteMany(collection: string, filter: Record<string, any>, options?: { container?: string; db?: string; }): number` | Delete documents matching a filter (use with care — this mutates device state) |

### `RedisHelper` (class)

RedisHelper - Utility for reading and writing Redis on the device

Source: [`src/helpers/redis.helper.ts`](../src/helpers/redis.helper.ts#L19)

| Member | Description |
|---|---|
| `static exec(args: Array<string \| number>, options?: RedisOptions): string` | Run one Redis command and return redis-cli's raw output (no "(nil)" / "(integer)" decoration) |
| `static ping(options?: RedisOptions): boolean` | Test the Redis connection |
| `static get(key: string, options?: RedisOptions): string \| null` | Value of a string key, or null when it doesn't exist |
| `static set(key: string, value: string, ttlSeconds?: number, options?: RedisOptions): void` | Set a string key |
| `static del(keys: string \| string[], options?: RedisOptions): number` | Delete one or more keys; returns how many were deleted |
| `static exists(key: string, options?: RedisOptions): boolean` | Whether a key exists |
| `static ttl(key: string, options?: RedisOptions): number` | Seconds until a key expires: -1 when it has no expiry, -2 when it doesn't exist |
| `static hgetall(key: string, options?: RedisOptions): Record<string, string>` | All field/value pairs of a hash ({} when it doesn't exist) |
| `static hget(key: string, field: string, options?: RedisOptions): string \| null` | One hash field, or null when it doesn't exist |
| `static hset(key: string, field: string, value: string, options?: RedisOptions): void` | Set a hash field |
| `static hdel(key: string, fields: string \| string[], options?: RedisOptions): number` | Delete hash field(s); returns how many were deleted |
| `static hexists(key: string, field: string, options?: RedisOptions): boolean` | Whether a hash field exists |
| `static keys(pattern?: string, options?: RedisOptions): string[]` | Keys matching a pattern. Uses SCAN, so it doesn't block Redis the way KEYS does on a large database. |

### `ShellHelper` (class)

ShellHelper - Execute shell commands directly on the device

Source: [`src/helpers/shell.helper.ts`](../src/helpers/shell.helper.ts#L15)

| Member | Description |
|---|---|
| `static MAX_OUTPUT_BYTES: number` | Output kept from a command. Node's execSync default (1 MB) is less than some service logs |
| `static exec(command: string, throwOnError?: boolean, timeoutMs?: number): string` | Execute a shell command on the device |
| `static canSudo(): boolean` | Whether commands need (and can use) sudo: not already root, and sudo works without a password prompt. Cached for the run. In the privileged test container the tests run as root, so this is false there. |
| `static execSudo(command: string): string` | Execute a command with sudo when it's needed and available, otherwise directly (e.g. as root in the test container, or as a user in the docker group on a workstation) |
| `static test(command: string): boolean` | Test if a command succeeds (returns true/false, doesn't throw) |
| `static execWithResult(command: string, timeoutMs?: number): ShellResult` | Execute a command and return full result with exit code |
| `static fileExists(path: string): boolean` | Check if a file exists |
| `static dirExists(path: string): boolean` | Check if a directory exists |
| `static readFile(path: string): string` | Read a file's contents |
| `static readJson<T = any>(path: string): T` | Read JSON file and parse it |
| `static execOnHost(command: string, asUser?: string, timeoutMs?: number): string` | Execute a command on the host system. |
| `static isInContainer(): boolean` | Check if we're running inside a container (cached for the run) |
| `static waitFor(condition: () => boolean \| Promise<boolean>, timeoutMs?: number, intervalMs?: number): Promise<void>` | Wait for a condition to be true |

## support

Source: `src/support/index.ts`

| Export | Description |
|---|---|
| `Browser` (type) | A Browser is created via [browserType.launch([options])](https://playwright.dev/docs/api/class-browsertype#browser-type-launch). An example of using a [Browser](https://playwright.dev/docs/api/class-browser) to create a [Page](https://playwright.dev/docs/api/class-page): |
| `BrowserContext` (type) | BrowserContexts provide a way to operate multiple independent browser sessions. |
| `expect: Expect<{}>` |  |
| `Page` (type) | Page provides methods to interact with a single tab in a [Browser](https://playwright.dev/docs/api/class-browser), or an [extension background page](https://developer.chrome.com/extensions/background_pages) in Chromium. One [Browser](https://playwright.dev/docs/api/class-browser) instance might have multiple [Page](https://playwright.dev/docs/api/class-page) instances. |
| `webUiConfig: WebUiConfig` |  |
| `WebUiConfig` (type) | Web UI Configuration |
| `withScreenshots<C>(fn: (context: C) => unknown): (context: C) => Promise<unknown>` | Wrap a test's function so it ends with a screenshot of the web UI page, "end-passed" or "end-failed", taken before the test finishes so it can be attached to its result. It gets only the time the test has left; if that's too little, the setup file's afterEach takes it instead (not attached). it(name, withScreenshots(async () =&gt; { ... })) |

### `BrowserSetup` (class)

Source: [`src/support/utils/browser-setup.ts`](../src/support/utils/browser-setup.ts#L10)

| Member | Description |
|---|---|
| `static setup(credentials?: { username: string; password: string; }): Promise<{ browser: Browser; context: BrowserContext; page: Page; }>` | Initialize browser, context, and page |
| `static teardown(): Promise<void>` | Cleanup browser resources |
| `static getInstances(): { browser: Browser \| null; context: BrowserContext \| null; page: Page \| null; }` | Get current instances (useful for accessing in tests) |

### `Evidence` (class)

Source: [`src/support/utils/evidence.ts`](../src/support/utils/evidence.ts#L67)

| Member | Description |
|---|---|
| `static activePage: Page \| undefined` | The web UI page open now (set by PageManager), for the end-of-test screenshot |
| `static enabled: boolean` |  |
| `static format: 'png' \| 'webp'` | png (default) or webp |
| `static rootDir: string` |  |
| `static startTest({ file, test, id, retry, timeout, annotate, }: { file?: string; test: string; id?: string; retry?: number; timeout?: number; annotate?: Annotate; }): void` | A test is starting (called from the tests' setup file): name its screenshot folder, and keep its annotate so screenshots taken while it runs are attached to its result. |
| `static finishTest(failed: boolean): Promise<void>` | A test has finished (called from the setup file's afterEach): if a web UI page is still open and the test didn't take its end screenshot (withScreenshots), take it now. It's too late to attach it to the result, and the test's timeout no longer applies (the hook has its own). |
| `static screenshot(page: Page \| undefined, label: string): Promise<string \| undefined>` | Save a full-page screenshot of the page; returns its path, or undefined if it wasn't taken |
| `static runWithEndScreenshot<T>(timeout: number \| undefined, fn: () => T \| Promise<T>): Promise<T>` | Run a test function as the current attempt, with its end screenshot (see withScreenshots) |

### `PageManager` (class)

Source: [`src/support/utils/page-manager.ts`](../src/support/utils/page-manager.ts#L16)

| Member | Description |
|---|---|
| `static create({ credentials }?: { credentials?: { username: string; password: string; }; }): Promise<PageManager>` | Initialize the PageManager with browser setup |
| `homePage: HomePage` |  |
| `browser: Browser` |  |
| `context: BrowserContext` |  |
| `page: Page` |  |
| `screenshot(label: string): Promise<string \| undefined>` | Save a full-page screenshot of what the browser shows now, as evidence (see Evidence). Never fails the test. |
| `cleanup(): Promise<void>` | Cleanup all browser resources |

## constants

Source: `src/constants/index.ts`

| Export | Description |
|---|---|
| `DEVICE_APPS_DIR: '/home/device/device-apps'` |  |
| `DEVICE_HOME: '/home/device'` | Device file paths and directories |
| `HOSTNAME_PATH: '/etc/hostname'` |  |
| `LOGS_DIR: '/home/device/device-apps/logs'` |  |

import { LogParser } from '../log-parser.helper';
import type { LogEntry } from '../../types';

/**
 * LocalApi log matcher functions
 *
 * Pure functions for querying and validating local-api container logs
 *
 * @example
 * import * as LocalApi from './local-api';
 * const logs = DockerHelper.getContainerLogs('local-api');
 *
 * if (LocalApi.hasHttpServerRunning(logs)) {
 *   console.log('Server is running');
 *   console.log('Version:', LocalApi.getVersion(logs));
 * }
 */

/**
 * Check if database is connected
 */
export function isDatabaseConnected(logs: string): boolean {
  return LogParser.count(logs, 'database connected') > 0;
}

/**
 * Check if MQTT client is connected
 */
export function isMqttConnected(logs: string): boolean {
  return LogParser.count(logs, 'Client connected to broker') > 0;
}

/**
 * Check if HTTP server is running
 */
export function hasHttpServerRunning(logs: string): boolean {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return false;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return false;

  const serverStatus = metrics.find((m: any) => m.httpServerRunning !== undefined);
  return serverStatus?.httpServerRunning === true;
}

/**
 * Get HTTP server start time
 */
export function getHttpServerStartTime(logs: string): string | null {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return null;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return null;

  const serverStatus = metrics.find((m: any) => m.httpServerStartedAt !== undefined);
  return serverStatus?.httpServerStartedAt || null;
}

/**
 * Get active TLS artifact ID
 */
export function getActiveTlsArtifactId(logs: string): string | null {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return null;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return null;

  const tlsStatus = metrics.find((m: any) => m.activeTlsArtifactId !== undefined);
  return tlsStatus?.activeTlsArtifactId || null;
}

/**
 * Check if CSR was created
 */
export function hasCreatedCSR(logs: string): boolean {
  return LogParser.count(logs, 'Creating CSR for') > 0 ||
         LogParser.count(logs, 'Created TLS artifact') > 0 ||
         LogParser.count(logs, 'Setting CSR redelivery timer') > 0;
}

/**
 * Get all CSR artifact IDs
 */
export function getCsrArtifactIds(logs: string): string[] {
  const payloadIds = LogParser.extractFieldValues(logs, 'payload.tlsArtifactId');

  const artifactLogs = LogParser.findMatches(logs, /Created TLS artifact/);
  const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

  const messageIds: string[] = [];
  artifactLogs.forEach(entry => {
    const matches = entry.raw.match(uuidPattern);
    if (matches) {
      messageIds.push(...matches);
    }
});

  return [...new Set([...payloadIds, ...messageIds])];
}

/**
 * Check if CSR was sent to public-api
 */
export function hasSentCSR(logs: string): boolean {
  return LogParser.count(logs, 'Send CSR for CSR') > 0;
}

/**
 * Check if using fallback self-signed certificate
 */
export function isUsingFallbackCertificate(logs: string): boolean {
  return LogParser.count(logs, 'generating fallback self-signed certificate') > 0;
}

/**
 * Check if server is listening
 */
export function isServerListening(logs: string): boolean {
  return LogParser.count(logs, 'Server listening at https://') > 0;
}

/**
 * Check if local-api has started
 */
export function hasStarted(logs: string): boolean {
  return LogParser.count(logs, 'local-api has been started') > 0;
}

/**
 * Get last birth message
 */
export function getLastBirthMessage(logs: string): LogEntry | null {
  return LogParser.findLastByField(logs, 'type', 'localApi_birth');
}

/**
 * Get all CSR requests
 */
export function getCsrRequests(logs: string): LogEntry[] {
  return LogParser.findByField(logs, 'type', 'localApi_certificateSigningRequest');
}

/**
 * Get CSR acknowledgments
 */
export function getCsrAcknowledgments(logs: string): LogEntry[] {
  return LogParser.findByField(logs, 'type', 'localApi_certificateSigningRequestAck');
}

/**
 * Get token count
 */
export function getTokenCount(logs: string): number | null {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return null;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return null;

  const tokenStatus = metrics.find((m: any) => m.tokensCount !== undefined);
  return tokenStatus?.tokensCount ?? null;
}

/**
 * Get notification counts
 */
export function getNotificationCounts(logs: string): {
  sent: number;
  delivered: number;
  failed: number;
} | null {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return null;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return null;

  const sentMetric = metrics.find((m: any) => m.notificationsSentCount !== undefined);
  const deliveredMetric = metrics.find((m: any) => m.notificationsDeliveredCount !== undefined);
  const failedMetric = metrics.find((m: any) => m.notificationsFailedCount !== undefined);

  return {
    sent: sentMetric?.notificationsSentCount ?? 0,
    delivered: deliveredMetric?.notificationsDeliveredCount ?? 0,
    failed: failedMetric?.notificationsFailedCount ?? 0,
};
}

/**
 * Get last error
 */
export function getLastError(logs: string): string | null {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return null;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return null;

  const errorStatus = metrics.find((m: any) => m.lastError !== undefined);
  return errorStatus?.lastError || null;
}

/**
 * Get API version
 */
export function getVersion(logs: string): string | null {
  const lastStatus = getLastBirthMessage(logs);
  if (!lastStatus) return null;

  const metrics = lastStatus.metrics;
  if (!Array.isArray(metrics)) return null;

  const versionMetric = metrics.find((m: any) => m.version !== undefined);
  return versionMetric?.version || null;
}

/**
 * Get error logs
 */
export function getErrors(logs: string): LogEntry[] {
  return LogParser.getErrors(logs);
}

/**
 * Check if logs contain errors
 */
export function hasErrors(logs: string): boolean {
  return LogParser.hasErrors(logs);
}

/**
 * Get log time range
 */
export function getTimeRange(logs: string): { start: number; end: number } | null {
  return LogParser.getTimeRange(logs);
}

/**
 * Check if logs contain a sequence of patterns in order
 */
export function containsSequence(logs: string, patterns: (string | RegExp)[]): boolean {
  if (patterns.length === 0) return true;
  if (patterns.length === 1) return LogParser.count(logs, patterns[0]) > 0;

  const entries = LogParser.parseJsonLogs(logs);
  let lastMatchIndex = -1;

  for (const pattern of patterns) {
    const regex = typeof pattern === 'string' ? new RegExp(pattern, 'i') : pattern;

    let found = false;
    for (let i = lastMatchIndex + 1; i < entries.length; i++) {
      const entry = entries[i];
      if (regex.test(entry.message) || regex.test(entry.raw)) {
        lastMatchIndex = i;
        found = true;
        break;
      }
    }

    if (!found) {
      return false;
    }
}

  return true;
}

/**
 * Get the log entries that match a sequence of patterns
 */
export function getSequence(logs: string, patterns: (string | RegExp)[]): LogEntry[] {
  if (patterns.length === 0) return [];

  const entries = LogParser.parseJsonLogs(logs);
  const matches: LogEntry[] = [];
  let lastMatchIndex = -1;

  for (const pattern of patterns) {
    const regex = typeof pattern === 'string' ? new RegExp(pattern, 'i') : pattern;

    let found = false;
    for (let i = lastMatchIndex + 1; i < entries.length; i++) {
      const entry = entries[i];
      if (regex.test(entry.message) || regex.test(entry.raw)) {
        matches.push(entry);
        lastMatchIndex = i;
        found = true;
        break;
      }
    }

    if (!found) {
      return [];
    }
}

  return matches;
}

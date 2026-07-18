import { LogParser } from '../log-parser.helper';
import type { LogEntry } from '../../types';

/**
 * CertificateManager log matcher functions
 *
 * functions for querying and validating certificate-manager container logs
 *
 * @example
 * const logs = DockerHelper.getContainerLogs('certificate-manager');
 *
 * if (CertificateManager.hasStarted(logs)) {
 *   console.log('Certificate manager is running');
 * }
 */
/**
 * Check if certificate manager has started
 */
export function hasStarted(logs: string): boolean {
  return LogParser.count(logs, 'certificate-manager') > 0 ||
         LogParser.count(logs, 'Starting') > 0 ||
         LogParser.count(logs, 'CSR for') > 0 ||
         LogParser.count(logs, 'cron-service') > 0;
}

/**
 * Check if MQTT is connected
 */
export function isMqttConnected(logs: string): boolean {
  return LogParser.count(logs, 'MQTT connected') > 0 ||
         LogParser.count(logs, 'Connected to broker') > 0;
}

/**
 * Check if processing certificates
 */
export function hasProcessedCertificates(logs: string): boolean {
  return LogParser.count(logs, 'Processing certificate') > 0 ||
         LogParser.count(logs, 'Certificate processed') > 0 ||
         LogParser.count(logs, 'CSR for') > 0 ||
         LogParser.count(logs, 'acknowledged') > 0;
}

/**
 * Get certificate processing logs
 */
export function getCertificateProcessingLogs(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /Processing certificate|Certificate processed|CSR for/);
}

/**
 * Check for certificate errors
 */
export function hasCertificateErrors(logs: string): boolean {
  return LogParser.count(logs, /certificate.*error|error.*certificate/i) > 0;
}

/**
 * Get certificate error logs
 */
export function getCertificateErrors(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /certificate.*error|error.*certificate/i);
}

/**
 * Check if received CSR response
 */
export function hasReceivedCsrResponse(logs: string): boolean {
  return LogParser.count(logs, 'CSR response') > 0 ||
         LogParser.count(logs, 'Certificate received') > 0 ||
         (LogParser.count(logs, 'CSR for') > 0 && LogParser.count(logs, 'acknowledged') > 0);
}

/**
 * Get CSR response logs
 */
export function getCsrResponses(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /CSR response|Certificate received|acknowledged/);
}

/**
 * Check if certificate was installed
 */
export function hasCertificateInstalled(logs: string): boolean {
  return LogParser.count(logs, 'Certificate installed') > 0 ||
         LogParser.count(logs, 'Installing certificate') > 0;
}

/**
 * Get certificate installation logs
 */
export function getCertificateInstallations(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /Certificate installed|Installing certificate/);
}

/**
 * Check for certificate renewal activity
 */
export function hasCertificateRenewal(logs: string): boolean {
  return LogParser.count(logs, /renew|renewal/i) > 0;
}

/**
 * Get certificate renewal logs
 */
export function getCertificateRenewals(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /renew|renewal/i);
}

/**
 * Check for certificate expiry warnings
 */
export function hasCertificateExpiryWarnings(logs: string): boolean {
  return LogParser.count(logs, /expir|expires/i) > 0;
}

/**
 * Get certificate expiry warning logs
 */
export function getCertificateExpiryWarnings(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /expir|expires/i);
}

/**
 * Get all certificate artifact IDs
 */
export function getCertificateArtifactIds(logs: string): string[] {
  const ids = LogParser.extractFieldValues(logs, 'certificateId');
  const uuidPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

  const entries = LogParser.findMatches(logs, uuidPattern);
  const uuids: string[] = [];

  entries.forEach(entry => {
    const matches = entry.raw.match(uuidPattern);
    if (matches) {
      uuids.push(...matches);
    }
});

  return [...new Set([...ids, ...uuids])];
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

import { LogParser } from '../log-parser.helper';
import type { LogEntry } from '../../types';

/**
 * MqttBroker log matcher functions
 *
 * Pure functions for querying and validating mqtt-broker (MQTT broker) logs
 *
 * @example
 * const logs = DockerHelper.getContainerLogs('mqtt-broker');
 *
 * if (MqttBroker.hasStartedSuccessfully(logs)) {
 *   console.log('Broker is running');
 *   const clients = MqttBroker.getConnectedClientIds(logs);
 *   console.log('Connected clients:', clients);
 * }
 */
/**
 * Check if broker started successfully
 */
export function hasStartedSuccessfully(logs: string): boolean {
  return LogParser.count(logs, 'mosquitto version') > 0 ||
         LogParser.count(logs, 'Opening ipv4 listen socket') > 0 ||
         LogParser.count(logs, 'New client connected') > 0;
}

/**
 * Check if accepting connections
 */
export function isAcceptingConnections(logs: string): boolean {
  return LogParser.count(logs, 'New client connected') > 0;
}

/**
 * Get mosquitto version
 */
export function getVersion(logs: string): string | null {
  const match = LogParser.findFirst(logs, /mosquitto version (\S+)/);
  if (!match) return null;

  const versionMatch = match.raw.match(/mosquitto version (\S+)/);
  return versionMatch ? versionMatch[1] : null;
}

/**
 * Get client connection logs
 */
export function getClientConnections(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /New client connected/);
}

/**
 * Get client disconnection logs
 */
export function getClientDisconnections(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /Client .* disconnected/);
}

/**
 * Count client connections
 */
export function getClientConnectionCount(logs: string): number {
  return LogParser.count(logs, /New client connected/);
}

/**
 * Count client disconnections
 */
export function getClientDisconnectionCount(logs: string): number {
  return LogParser.count(logs, /Client .* disconnected/);
}

/**
 * Check if specific client connected
 */
export function hasClientConnected(logs: string, clientId: string): boolean {
  const connections = LogParser.findMatches(logs, /New client connected from .* as (.+)/);
  return connections.some(entry => {
    const match = entry.raw.match(/as (.+?)[\s(]/);
    if (match) {
      const fullClientId = match[1];
      return fullClientId.includes(`/${clientId}`) || fullClientId === clientId;
    }
    return false;
});
}

/**
 * Get all connected client IDs
 */
export function getConnectedClientIds(logs: string): string[] {
  const connections = LogParser.findMatches(logs, /New client connected from .* as (.+)/);
  const clientIds: string[] = [];

  for (const entry of connections) {
    const match = entry.raw.match(/as (.+?)[\s(]/);
    if (match) {
      const fullClientId = match[1];
      const parts = fullClientId.split('/');
      const shortName = parts[parts.length - 1]; // e.g. "device/client-1" → "client-1"
      clientIds.push(shortName);
    }
}

  return [...new Set(clientIds)];
}

/**
 * Check if database persistence enabled
 */
export function isDatabasePersistenceEnabled(logs: string): boolean {
  return LogParser.count(logs, /Saving in-memory database/) > 0;
}

/**
 * Check for authentication failures
 */
export function hasAuthenticationFailures(logs: string): boolean {
  return LogParser.count(logs, /authentication failed/) > 0 ||
         LogParser.count(logs, /Bad username or password/) > 0;
}

/**
 * Count authentication failures
 */
export function getAuthenticationFailureCount(logs: string): number {
  return LogParser.count(logs, /authentication failed|Bad username or password/);
}

/**
 * Check for topic subscriptions
 * Mosquitto logs subscriptions in various formats, check for any subscription activity
 */
export function hasTopicSubscriptions(logs: string): boolean {
  // Look for various indicators of subscription activity
  return LogParser.count(logs, 'subscribed to topic') > 0 ||
         LogParser.count(logs, 'Sending PUBLISH') > 0 ||
         LogParser.count(logs, 'Received SUBSCRIBE') > 0 ||
         (LogParser.count(logs, 'New client connected') > 0 && getClientConnectionCount(logs) > 0);
}

/**
 * Get list of subscribed topics
 */
export function getSubscribedTopics(logs: string): string[] {
  const subscriptions = LogParser.findMatches(logs, /subscribed to topic (.+)/);
  return [...new Set(
    subscriptions
      .map(entry => {
        const match = entry.raw.match(/subscribed to topic (.+?)(\s|$)/);
        return match ? match[1] : null;
      })
      .filter((topic): topic is string => topic !== null)
  )];
}

/**
 * Check for warnings
 */
export function hasWarnings(logs: string): boolean {
  return LogParser.count(logs, /Warning/) > 0;
}

/**
 * Get warning messages
 */
export function getWarnings(logs: string): LogEntry[] {
  return LogParser.findMatches(logs, /Warning/);
}

/**
 * Check if broker restarted
 */
export function hasRestarted(logs: string): boolean {
  return LogParser.count(logs, /mosquitto version/) > 1;
}

/**
 * Count broker restarts
 */
export function getRestartCount(logs: string): number {
  return LogParser.count(logs, /mosquitto version/);
}

/**
 * Get listening ports
 */
export function getListeningPorts(logs: string): string[] {
  const portLogs = LogParser.findMatches(logs, /Opening .* listen socket on port (\d+)/);
  const ports: string[] = [];

  for (const entry of portLogs) {
    const match = entry.raw.match(/port (\d+)/);
    if (match) {
      ports.push(match[1]);
    }
}

  return [...new Set(ports)];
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

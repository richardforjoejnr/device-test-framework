import { LogParser } from '../log-parser.helper';
import type { LogEntry } from '../../types';

/**
 * Common log matcher functions
 *
 * Shared utility functions for all log matchers
 */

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

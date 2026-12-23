import type { LogEntry } from '../types';

/** A pino log line: when it was logged (ms since the epoch) and its message */
export interface TimedLogLine {
  time: number;
  msg: string;
}

/**
 * LogParser - Utility for parsing and analyzing logs
 *
 * Two standard parsers are provided:
 * - `parseJsonLogs` — one JSON object per line (pino/bunyan/winston style)
 * - `parseTextLogs` — plain-text lines with best-effort timestamp/level extraction
 *
 * All query helpers (findMatches, getErrors, count, ...) use `parse()`, which
 * auto-detects the format per line, so they work on either kind of log.
 */
export class LogParser {
  /**
   * Parse logs, auto-detecting JSON vs plain-text per line
   * @param logs - Raw log output
   */
  static parse(logs: string): LogEntry[] {
    return logs
      .split('\n')
      .filter(Boolean)
      .map(line => (line.trimStart().startsWith('{') ? this.parseJsonLine(line) : this.parseTextLine(line)));
  }

  /**
   * Parse JSON-formatted logs (one JSON object per line)
   * Lines that fail to parse as JSON fall back to text parsing.
   * @param logs - Raw log output
   */
  static parseJsonLogs(logs: string): LogEntry[] {
    return logs
      .split('\n')
      .filter(Boolean)
      .map(line => this.parseJsonLine(line));
  }

  /**
   * The JSON lines of a pino-style log as { time, msg }, skipping lines that aren't JSON or have no `time`.
   * Use it to look only at recent lines, e.g. `parseTimedLines(logs).filter(l => l.time > startedAt)`.
   */
  static parseTimedLines(logs: string): TimedLogLine[] {
    return logs.split('\n').flatMap(line => {
      try {
        const entry = JSON.parse(line) as { time?: number; msg?: unknown };
        return typeof entry.time === 'number' ? [{ time: entry.time, msg: String(entry.msg ?? '') }] : [];
      } catch {
        return [];
      }
    });
  }

  /**
   * Parse plain-text logs
   *
   * Best-effort extraction per line:
   * - timestamp: leading ISO-8601 (`2026-07-18T10:00:00.000Z`) or `YYYY-MM-DD HH:mm:ss`
   * - level: first `ERROR|WARN|INFO|DEBUG|TRACE|FATAL` token (bare or bracketed), else `info`
   * - message: the full line
   *
   * @param logs - Raw log output
   */
  static parseTextLogs(logs: string): LogEntry[] {
    return logs
      .split('\n')
      .filter(Boolean)
      .map(line => this.parseTextLine(line));
  }

  private static parseJsonLine(line: string): LogEntry {
    try {
      const parsed = JSON.parse(line);
      return {
        timestamp: parsed.epoch || parsed.timestamp || parsed.time || Date.now(),
        level: parsed.level || 'info',
        component: parsed.component || parsed.source || parsed.name || 'unknown',
        message: parsed.msg || parsed.message || '',
        raw: line,
        ...parsed, // Include all original fields
      };
    } catch {
      return this.parseTextLine(line);
    }
  }

  private static parseTextLine(line: string): LogEntry {
    const timestampMatch = line.match(
      /(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/
    );
    const timestamp = timestampMatch ? new Date(timestampMatch[1].replace(' ', 'T')).getTime() : Date.now();

    const levelMatch = line.match(/\b(FATAL|ERROR|WARN(?:ING)?|INFO|DEBUG|TRACE)\b/i);
    const level = levelMatch ? levelMatch[1].toLowerCase().replace('warning', 'warn') : 'info';

    return {
      timestamp: Number.isNaN(timestamp) ? Date.now() : timestamp,
      level,
      component: 'unknown',
      message: line,
      raw: line,
    };
  }

  /**
   * Find log entries matching a pattern
   * @param logs - Raw log output
   * @param pattern - String or RegExp to match against
   */
  static findMatches(logs: string, pattern: string | RegExp): LogEntry[] {
    const entries = this.parse(logs);
    const regex = typeof pattern === 'string' ? new RegExp(pattern, 'i') : pattern;

    return entries.filter(entry =>
      regex.test(entry.message) || regex.test(entry.raw)
    );
  }

  /**
   * Check if logs contain all expected patterns
   * @param logs - Raw log output
   * @param patterns - Array of patterns to search for
   */
  static containsAll(logs: string, patterns: string[]): boolean {
    const entries = this.parse(logs);
    const allLogs = entries.map(e => e.raw).join('\n');

    return patterns.every(pattern => {
      const regex = new RegExp(pattern, 'i');
      return regex.test(allLogs);
    });
  }

  /**
   * Check if logs contain any of the patterns
   * @param logs - Raw log output
   * @param patterns - Array of patterns to search for
   */
  static containsAny(logs: string, patterns: string[]): boolean {
    const entries = this.parse(logs);
    const allLogs = entries.map(e => e.raw).join('\n');

    return patterns.some(pattern => {
      const regex = new RegExp(pattern, 'i');
      return regex.test(allLogs);
    });
  }

  /**
   * Find first occurrence of a pattern
   * @param logs - Raw log output
   * @param pattern - Pattern to search for
   */
  static findFirst(logs: string, pattern: string | RegExp): LogEntry | null {
    const matches = this.findMatches(logs, pattern);
    return matches.length > 0 ? matches[0] : null;
  }

  /**
   * Find last occurrence of a pattern
   * @param logs - Raw log output
   * @param pattern - Pattern to search for
   */
  static findLast(logs: string, pattern: string | RegExp): LogEntry | null {
    const matches = this.findMatches(logs, pattern);
    return matches.length > 0 ? matches[matches.length - 1] : null;
  }

  /**
   * Get entries filtered by log level
   * @param logs - Raw log output
   * @param level - Log level to filter by (error, warn, info, debug, etc.)
   */
  static getByLevel(logs: string, level: string): LogEntry[] {
    const entries = this.parse(logs);
    return entries.filter(e => {
      // Handle both string levels and numeric levels (bunyan/pino format)
      const entryLevel = typeof e.level === 'string' ? e.level.toLowerCase() : String(e.level);
      const targetLevel = level.toLowerCase();

      // Map numeric levels to string levels (bunyan/pino format)
      const levelMap: Record<string, string[]> = {
        'fatal': ['60', 'fatal'],
        'error': ['50', 'error'],
        'warn': ['40', 'warn', 'warning'],
        'info': ['30', 'info'],
        'debug': ['20', 'debug'],
        'trace': ['10', 'trace'],
      };

      const targetLevels = levelMap[targetLevel] || [targetLevel];
      return targetLevels.includes(entryLevel);
    });
  }

  /**
   * Get entries filtered by component
   * @param logs - Raw log output
   * @param component - Component name to filter by
   */
  static getByComponent(logs: string, component: string): LogEntry[] {
    const entries = this.parse(logs);
    return entries.filter(e => e.component.toLowerCase().includes(component.toLowerCase()));
  }

  /**
   * Count occurrences of a pattern
   * @param logs - Raw log output
   * @param pattern - Pattern to count
   */
  static count(logs: string, pattern: string | RegExp): number {
    return this.findMatches(logs, pattern).length;
  }

  /**
   * Get error entries
   * @param logs - Raw log output
   */
  static getErrors(logs: string): LogEntry[] {
    return this.getByLevel(logs, 'error');
  }

  /**
   * Check if logs contain any errors
   * @param logs - Raw log output
   */
  static hasErrors(logs: string): boolean {
    return this.getErrors(logs).length > 0;
  }

  /**
   * Extract structured data from logs matching a pattern
   * @param logs - Raw log output
   * @param pattern - Pattern with named capture groups
   */
  static extract(logs: string, pattern: RegExp): Record<string, string>[] {
    const entries = this.parse(logs);
    const results: Record<string, string>[] = [];

    for (const entry of entries) {
      const match = entry.raw.match(pattern);
      if (match && match.groups) {
        results.push(match.groups);
      }
    }

    return results;
  }

  /**
   * Get time range of logs
   * @param logs - Raw log output
   */
  static getTimeRange(logs: string): { start: number; end: number } | null {
    const entries = this.parse(logs);
    if (entries.length === 0) {
      return null;
    }

    const timestamps = entries.map(e => e.timestamp).filter(t => t && t > 0);
    if (timestamps.length === 0) {
      return null;
    }

    return {
      start: Math.min(...timestamps),
      end: Math.max(...timestamps),
    };
  }

  /**
   * Find log entries where a nested field matches a value
   * Supports dot notation for nested paths (e.g., 'payload.sensorId')
   *
   * @param logs - Raw log output
   * @param path - Dot-notation path to the field (e.g., 'payload.sensorId' or 'metrics[0].serverRunning')
   * @param value - Expected value (can be string, number, boolean, or undefined for existence check)
   *
   * @example
   * // Find logs with specific sensorId
   * LogParser.findByField(logs, 'payload.sensorId', 'SENSOR-1234')
   *
   * @example
   * // Find logs where httpServerRunning is true
   * LogParser.findByField(logs, 'metrics[0].serverRunning', true)
   *
   * @example
   * // Find logs that have a sensorId field (any value)
   * LogParser.findByField(logs, 'payload.sensorId')
   */
  static findByField(logs: string, path: string, value?: any): LogEntry[] {
    const entries = this.parseJsonLogs(logs);

    return entries.filter(entry => {
      const fieldValue = this.getNestedValue(entry, path);

      if (value === undefined) {
        return fieldValue !== undefined;
      }

      return fieldValue === value;
    });
  }

  /**
   * Get the last log entry where a nested field matches a value
   *
   * @param logs - Raw log output
   * @param path - Dot-notation path to the field
   * @param value - Expected value (optional, checks existence if not provided)
   *
   * @example
   * // Get last status log
   * const lastStatus = LogParser.findLastByField(logs, 'metrics[0].serverRunning', true)
   */
  static findLastByField(logs: string, path: string, value?: any): LogEntry | null {
    const matches = this.findByField(logs, path, value);
    return matches.length > 0 ? matches[matches.length - 1] : null;
  }

  /**
   * Get nested value from an object using dot notation path
   * Supports array indexing with brackets (e.g., 'metrics[0].value')
   *
   * @param obj - Object to traverse
   * @param path - Dot-notation path (e.g., 'payload.sensorId' or 'metrics[0].serverRunning')
   */
  private static getNestedValue(obj: any, path: string): any {
    if (!obj || !path) {
      return undefined;
    }

    const parts = path.split('.').flatMap(part => {
      const arrayMatch = part.match(/^(.+?)\[(\d+)\]$/);
      if (arrayMatch) {
        return [arrayMatch[1], parseInt(arrayMatch[2], 10)];
      }
      return part;
    });

    let current = obj;
    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined;
      }
      current = current[part];
    }

    return current;
  }

  /**
   * Extract values from a nested field across all log entries
   *
   * @param logs - Raw log output
   * @param path - Dot-notation path to extract
   *
   * @example
   * // Get all sensorId values from logs
   * const ids = LogParser.extractFieldValues(logs, 'payload.sensorId')
   * // Returns: ['SENSOR-1234', 'SENSOR-5678', ...]
   */
  static extractFieldValues(logs: string, path: string): any[] {
    const entries = this.parseJsonLogs(logs);

    return entries
      .map(entry => this.getNestedValue(entry, path))
      .filter(value => value !== undefined);
  }
}

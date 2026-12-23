import { ShellHelper } from './shell.helper';

export interface RedisOptions {
  /** Container to exec into (default: "redis") */
  container?: string;
  /** Database number (default: 0) */
  db?: number;
}

/**
 * RedisHelper - Utility for reading and writing Redis on the device
 *
 * Same approach as MongoHelper: Redis runs in a Docker container on the device and commands go through
 * `docker exec <container> redis-cli`, so the test container needs no Redis client or network route to the
 * database, only the Docker socket.
 *
 * Arguments are passed one by one and shell-quoted, so keys and values may contain spaces, quotes or `$`.
 */
export class RedisHelper {
  private static readonly DEFAULT_CONTAINER = 'redis';
  private static readonly DEFAULT_DB = 0;

  private static quote(arg: string | number): string {
    return `'${String(arg).replace(/'/g, `'\\''`)}'`;
  }

  /**
   * Run one Redis command and return redis-cli's raw output (no "(nil)" / "(integer)" decoration)
   * @param args - The command and its arguments, e.g. ['HGET', 'device:1', 'status']
   */
  static exec(args: Array<string | number>, options?: RedisOptions): string {
    const container = options?.container || this.DEFAULT_CONTAINER;
    const db = options?.db ?? this.DEFAULT_DB;
    return ShellHelper.exec(`docker exec ${container} redis-cli --raw -n ${db} ${args.map(a => this.quote(a)).join(' ')}`);
  }

  private static lines(output: string): string[] {
    return output.split('\n').map(line => line.trim()).filter(line => line.length > 0);
  }

  /** Test the Redis connection */
  static ping(options?: RedisOptions): boolean {
    try {
      return this.exec(['PING'], options) === 'PONG';
    } catch {
      return false;
    }
  }

  /** Value of a string key, or null when it doesn't exist */
  static get(key: string, options?: RedisOptions): string | null {
    return this.exists(key, options) ? this.exec(['GET', key], options) : null;
  }

  /**
   * Set a string key
   * @param ttlSeconds - Optional expiry
   */
  static set(key: string, value: string, ttlSeconds?: number, options?: RedisOptions): void {
    this.exec(ttlSeconds ? ['SET', key, value, 'EX', ttlSeconds] : ['SET', key, value], options);
  }

  /** Delete one or more keys; returns how many were deleted */
  static del(keys: string | string[], options?: RedisOptions): number {
    return parseInt(this.exec(['DEL', ...(Array.isArray(keys) ? keys : [keys])], options), 10);
  }

  /** Whether a key exists */
  static exists(key: string, options?: RedisOptions): boolean {
    return this.exec(['EXISTS', key], options) === '1';
  }

  /** Seconds until a key expires: -1 when it has no expiry, -2 when it doesn't exist */
  static ttl(key: string, options?: RedisOptions): number {
    return parseInt(this.exec(['TTL', key], options), 10);
  }

  /** All field/value pairs of a hash ({} when it doesn't exist) */
  static hgetall(key: string, options?: RedisOptions): Record<string, string> {
    const lines = this.exec(['HGETALL', key], options).split('\n');
    const hash: Record<string, string> = {};
    for (let i = 0; i + 1 < lines.length; i += 2) {
      if (lines[i]) hash[lines[i]] = lines[i + 1];
    }
    return hash;
  }

  /** One hash field, or null when it doesn't exist */
  static hget(key: string, field: string, options?: RedisOptions): string | null {
    return this.hexists(key, field, options) ? this.exec(['HGET', key, field], options) : null;
  }

  /** Set a hash field */
  static hset(key: string, field: string, value: string, options?: RedisOptions): void {
    this.exec(['HSET', key, field, value], options);
  }

  /** Delete hash field(s); returns how many were deleted */
  static hdel(key: string, fields: string | string[], options?: RedisOptions): number {
    return parseInt(this.exec(['HDEL', key, ...(Array.isArray(fields) ? fields : [fields])], options), 10);
  }

  /** Whether a hash field exists */
  static hexists(key: string, field: string, options?: RedisOptions): boolean {
    return this.exec(['HEXISTS', key, field], options) === '1';
  }

  /**
   * Keys matching a pattern. Uses SCAN, so it doesn't block Redis the way KEYS does on a large database.
   * @param pattern - Glob pattern, e.g. 'session:*'
   */
  static keys(pattern: string = '*', options?: RedisOptions): string[] {
    return [...new Set(this.lines(this.execScan(pattern, options)))];
  }

  private static execScan(pattern: string, options?: RedisOptions): string {
    const container = options?.container || this.DEFAULT_CONTAINER;
    const db = options?.db ?? this.DEFAULT_DB;
    return ShellHelper.exec(`docker exec ${container} redis-cli --raw -n ${db} --scan --pattern ${this.quote(pattern)}`);
  }
}

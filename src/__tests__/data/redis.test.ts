/**
 * Redis on the device, through docker exec + redis-cli (RedisHelper). Skipped when there's no "redis" container.
 * Every key this suite writes is namespaced and removed afterwards, so it's safe on a device in use.
 */

import { afterAll, describe, expect, it } from 'vitest';
import { RedisHelper, requireContainer } from '../../helpers';

const prefix = `device-tests:${process.pid}:`;

describe.skipIf(requireContainer('redis'))('Data - Redis', () => {
  afterAll(() => {
    const keys = RedisHelper.keys(`${prefix}*`);
    if (keys.length) RedisHelper.del(keys);
  });

  it('answers PING', () => {
    expect(RedisHelper.ping()).toBe(true);
  });

  it('round-trips a value with spaces, quotes and $, and expires it', () => {
    const key = `${prefix}greeting`;
    RedisHelper.set(key, `it's "$HOME"`, 60);
    expect(RedisHelper.get(key)).toBe(`it's "$HOME"`);
    expect(RedisHelper.ttl(key)).toBeGreaterThan(0);
  });

  it('reads and writes hashes', () => {
    const key = `${prefix}device`;
    RedisHelper.hset(key, 'status', 'online');
    RedisHelper.hset(key, 'firmware', '1.4.0.0');
    expect(RedisHelper.hgetall(key)).toEqual({ status: 'online', firmware: '1.4.0.0' });
    expect(RedisHelper.hdel(key, 'status')).toBe(1);
    expect(RedisHelper.hget(key, 'status')).toBeNull();
  });

  it('finds keys by pattern', () => {
    expect(RedisHelper.keys(`${prefix}*`).sort()).toEqual([`${prefix}device`, `${prefix}greeting`]);
  });
});

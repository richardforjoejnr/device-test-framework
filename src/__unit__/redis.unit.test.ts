import { afterEach, describe, expect, it, vi } from 'vitest';
import { RedisHelper } from '../helpers/redis.helper';
import { ShellHelper } from '../helpers/shell.helper';

describe('RedisHelper', () => {
  afterEach(() => vi.restoreAllMocks());

  it('execs redis-cli in the container with every argument quoted', () => {
    const exec = vi.spyOn(ShellHelper, 'exec').mockReturnValue('OK');
    RedisHelper.set("it's a key", 'value with $HOME and "quotes"', 60, { container: 'cache', db: 2 });
    expect(exec).toHaveBeenCalledWith(
      `docker exec cache redis-cli --raw -n 2 'SET' 'it'\\''s a key' 'value with $HOME and "quotes"' 'EX' '60'`,
    );
  });

  it('get returns null for a missing key without reading it', () => {
    const exec = vi.spyOn(ShellHelper, 'exec').mockReturnValueOnce('0');
    expect(RedisHelper.get('missing')).toBeNull();
    expect(exec).toHaveBeenCalledTimes(1);
  });

  it('get returns an empty string value as such', () => {
    vi.spyOn(ShellHelper, 'exec').mockReturnValueOnce('1').mockReturnValueOnce('');
    expect(RedisHelper.get('empty')).toBe('');
  });

  it('parses HGETALL pairs, keeping empty values', () => {
    vi.spyOn(ShellHelper, 'exec').mockReturnValue('status\nonline\nnote\n\nretries\n3');
    expect(RedisHelper.hgetall('device:1')).toEqual({ status: 'online', note: '', retries: '3' });
  });

  it('ping is false when redis-cli fails', () => {
    vi.spyOn(ShellHelper, 'exec').mockImplementation(() => {
      throw new Error('no such container');
    });
    expect(RedisHelper.ping()).toBe(false);
  });

  it('keys uses SCAN and de-duplicates', () => {
    const exec = vi.spyOn(ShellHelper, 'exec').mockReturnValue('a\nb\na\n');
    expect(RedisHelper.keys('session:*')).toEqual(['a', 'b']);
    expect(exec.mock.calls[0][0]).toBe(`docker exec redis redis-cli --raw -n 0 --scan --pattern 'session:*'`);
  });

  it('del and hdel return counts', () => {
    vi.spyOn(ShellHelper, 'exec').mockReturnValue('2');
    expect(RedisHelper.del(['a', 'b'])).toBe(2);
    expect(RedisHelper.hdel('h', ['x', 'y'])).toBe(2);
  });
});

describe('RedisHelper commands', () => {
  afterEach(() => vi.restoreAllMocks());

  const run = (fn: () => unknown, ...outputs: string[]) => {
    const exec = vi.spyOn(ShellHelper, 'exec');
    outputs.forEach(o => exec.mockReturnValueOnce(o));
    exec.mockReturnValue('');
    const result = fn();
    return { result, commands: exec.mock.calls.map(c => c[0].replace('docker exec redis redis-cli --raw -n 0 ', '')) };
  };

  it.each([
    ['ping', () => RedisHelper.ping(), ['PONG'], true, [`'PING'`]],
    ['ping not PONG', () => RedisHelper.ping(), ['LOADING'], false, [`'PING'`]],
    ['get', () => RedisHelper.get('k'), ['1', 'v'], 'v', [`'EXISTS' 'k'`, `'GET' 'k'`]],
    ['set without ttl', () => RedisHelper.set('k', 'v'), [], undefined, [`'SET' 'k' 'v'`]],
    ['del one key', () => RedisHelper.del('k'), ['1'], 1, [`'DEL' 'k'`]],
    ['exists', () => RedisHelper.exists('k'), ['1'], true, [`'EXISTS' 'k'`]],
    ['exists missing', () => RedisHelper.exists('k'), ['0'], false, [`'EXISTS' 'k'`]],
    ['ttl', () => RedisHelper.ttl('k'), ['-1'], -1, [`'TTL' 'k'`]],
    ['hgetall', () => RedisHelper.hgetall('h'), ['f\nv'], { f: 'v' }, [`'HGETALL' 'h'`]],
    ['hget', () => RedisHelper.hget('h', 'f'), ['1', 'v'], 'v', [`'HEXISTS' 'h' 'f'`, `'HGET' 'h' 'f'`]],
    ['hget missing', () => RedisHelper.hget('h', 'f'), ['0'], null, [`'HEXISTS' 'h' 'f'`]],
    ['hset', () => RedisHelper.hset('h', 'f', 'v'), [], undefined, [`'HSET' 'h' 'f' 'v'`]],
    ['hdel one field', () => RedisHelper.hdel('h', 'f'), ['1'], 1, [`'HDEL' 'h' 'f'`]],
    ['hexists', () => RedisHelper.hexists('h', 'f'), ['1'], true, [`'HEXISTS' 'h' 'f'`]],
    ['hexists missing', () => RedisHelper.hexists('h', 'f'), ['0'], false, [`'HEXISTS' 'h' 'f'`]],
  ] as const)('%s', (_name, fn, outputs, expected, commands) => {
    const r = run(fn, ...outputs);
    expect(r.result).toEqual(expected);
    expect(r.commands).toEqual(commands);
  });

  it('hgetall ignores a trailing field without a value, and an empty hash', () => {
    expect(run(() => RedisHelper.hgetall('h'), 'a\n1\nb').result).toEqual({ a: '1' });
    expect(run(() => RedisHelper.hgetall('h'), '').result).toEqual({});
  });

  it('keys defaults to every key and skips blank lines', () => {
    const r = run(() => RedisHelper.keys(), '  a  \n\n b\n');
    expect(r.result).toEqual(['a', 'b']);
    expect(r.commands[0]).toBe(`--scan --pattern '*'`);
  });
});

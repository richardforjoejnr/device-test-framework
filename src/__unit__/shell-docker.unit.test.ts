import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShellHelper } from '../helpers/shell.helper';
import { DockerHelper } from '../helpers/docker.helper';

const decode = (cmd: string) => Buffer.from(/echo (\S+) \| base64 -d/.exec(cmd)![1], 'base64').toString();

describe('ShellHelper.exec', () => {
  it('returns output larger than Node’s 1 MB default', () => {
    const out = ShellHelper.exec(`head -c ${2 * 1024 * 1024} /dev/zero | tr '\\0' 'a'`);
    expect(out.length).toBe(2 * 1024 * 1024);
  });

  it('honours the timeout', () => {
    expect(() => ShellHelper.exec('sleep 2', true, 200)).toThrow(/Command failed/);
  });

  it('returns stdout instead of throwing when asked', () => {
    expect(ShellHelper.exec('echo partial; exit 3', false)).toBe('partial');
  });

  it('execWithResult reports the exit code', () => {
    expect(ShellHelper.execWithResult('echo hi; exit 4')).toMatchObject({ stdout: 'hi', exitCode: 4 });
  });
});

describe('ShellHelper.execOnHost', () => {
  afterEach(() => vi.restoreAllMocks());

  it('in a container, enters the host namespaces with the command base64-encoded', () => {
    vi.spyOn(ShellHelper, 'isInContainer').mockReturnValue(true);
    const exec = vi.spyOn(ShellHelper, 'exec').mockReturnValue('ok');
    const command = 'echo "$HOME" $(whoami) `id -u`';

    expect(ShellHelper.execOnHost(command, 'device', 5000)).toBe('ok');
    const [cmd, throwOnError, timeout] = exec.mock.calls[0];
    expect(cmd).toMatch(/^nsenter -t 1 -m -u -n -i su - device -c "echo [A-Za-z0-9+/=]+ \| base64 -d \| sh"$/);
    expect(decode(cmd)).toBe(command);
    expect([throwOnError, timeout]).toEqual([false, 5000]);
  });

  it('in a container, runs as root with sh -c, still encoded', () => {
    vi.spyOn(ShellHelper, 'isInContainer').mockReturnValue(true);
    const exec = vi.spyOn(ShellHelper, 'exec').mockReturnValue('');
    ShellHelper.execOnHost('echo $PATH', '');
    expect(exec.mock.calls[0][0]).toMatch(/^nsenter -t 1 -m -u -n -i sh -c "echo /);
    expect(decode(exec.mock.calls[0][0])).toBe('echo $PATH');
  });

  it('outside a container, runs the command here', () => {
    vi.spyOn(ShellHelper, 'isInContainer').mockReturnValue(false);
    expect(ShellHelper.execOnHost('echo "$((6 * 7))"', '')).toBe('42');
  });
});

describe('DockerHelper.findContainer', () => {
  afterEach(() => vi.restoreAllMocks());

  const c = (name: string, status: string) => ({ id: name, name, image: `${name}:1.0.0`, status, created: '' });

  it('prefers a running match over one stuck restarting', () => {
    vi.spyOn(DockerHelper, 'getContainers').mockReturnValue([
      c('api-old', 'Restarting (1) 5 seconds ago'),
      c('api', 'Up 2 hours (healthy)'),
    ]);
    expect(DockerHelper.findContainer('api')?.name).toBe('api');
  });

  it('falls back to the first match, or null', () => {
    vi.spyOn(DockerHelper, 'getContainers').mockReturnValue([c('api', 'Restarting (1) 5 seconds ago')]);
    expect(DockerHelper.findContainer('api')?.name).toBe('api');
    expect(DockerHelper.findContainer('db')).toBeNull();
  });
});

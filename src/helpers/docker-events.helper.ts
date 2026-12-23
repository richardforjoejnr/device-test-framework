import { spawn, ChildProcessByStdio } from 'child_process';
import type { Readable } from 'stream';
import { ShellHelper } from './shell.helper';

/**
 * One Docker daemon event after JSON parsing. Mirrors the shape produced by
 * `docker events --format '{{json .}}'`, see https://docs.docker.com/reference/cli/docker/system/events/
 *
 *   Action: lifecycle ('start', 'die', 'stop', 'restart', 'kill', 'oom'...)
 *           or health ('health_status: healthy' / 'health_status: unhealthy'
 *           / 'health_status: starting').
 *   status: legacy duplicate of Action on container events. Some daemon
 *           versions only populate one or the other.
 */
export interface DockerEvent {
  Type?: string;
  Action?: string;
  status?: string;
  Actor?: {
    ID?: string;
    Attributes?: Record<string, string>;
  };
  time?: number;
  timeNano?: number;
}

/** Which container event to wait for, and for how long */
export interface WaitForEventOptions {
  /** Container ID or name to filter on. */
  containerId: string;
  /**
   * The `Action` value to wait for, exact match.
   * Examples:
   *   - 'start'
   *   - 'die'
   *   - 'restart'
   *   - 'health_status: healthy'
   *   - 'health_status: unhealthy'
   */
  eventName: string;
  /** Max time to wait before rejecting. Defaults to 30 000 ms. */
  timeoutMs?: number;
  /** Run `docker events` with `sudo` when it's needed and available (see ShellHelper.canSudo). Defaults to false. */
  sudo?: boolean;
}

/**
 * Push-based alternative to DockerHelper.waitForHealthy / waitForRunning.
 * Only covers lifecycle and health events; `docker events` doesn't carry log
 * output, so waitForLogText stays polling-based.
 *
 * Subscribe before the action that triggers the event, otherwise the event can
 * fire before the listener starts:
 *
 *   const healthy = DockerEventsHelper.waitForEvent({ containerId, eventName: 'health_status: healthy', sudo: true });
 *   DockerHelper.restart(containerId);
 *   await healthy;
 *
 * The `docker events` child is killed on resolve, reject or timeout. An
 * abandoned promise leaks it.
 */
export class DockerEventsHelper {
  /**
   * Wait for the first matching event on a container.
   *
   * Resolves with the parsed event when `evt.Action === eventName` (or
   * `evt.status === eventName` on older daemons that only populate that
   * field). Rejects after `timeoutMs` or if the child process errors.
   */
  static waitForEvent(opts: WaitForEventOptions): Promise<DockerEvent> {
    const { containerId, eventName, timeoutMs = 30_000, sudo = false } = opts;

    // --since now: `docker events` takes a moment to subscribe, so an action run straight after this call
    // (e.g. DockerHelper.restart) could emit its event before the listener is attached. The daemon replays
    // events from this point instead.
    const dockerArgs = [
      'events',
      '--since', (Date.now() / 1000).toFixed(3),
      '--format', '{{json .}}',
      '--filter', `container=${containerId}`,
    ];

    // Same rule as ShellHelper.execSudo: only when not root and sudo works without a prompt
    const useSudo = sudo && ShellHelper.canSudo();
    const cmd = useSudo ? 'sudo' : 'docker';
    const args = useSudo ? ['-n', 'docker', ...dockerArgs] : dockerArgs;

    let child: ChildProcessByStdio<null, Readable, Readable>;
    try {
      child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (err: any) {
      return Promise.reject(new Error(`Failed to spawn docker events: ${err?.message ?? err}`));
    }

    return new Promise<DockerEvent>((resolve, reject) => {
      let buffer = '';
      let settled = false;

      const cleanup = () => {
        if (!child.killed) {
          try {
            child.kill('SIGTERM');
          } catch {
            /* best effort */
          }
        }
      };

      const settle = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        fn();
      };

      const timer = setTimeout(() => {
        settle(() =>
          reject(
            new Error(
              `Timeout waiting for docker event "${eventName}" on container ${containerId} after ${timeoutMs}ms`,
            ),
          ),
        );
      }, timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => {
        buffer += chunk.toString('utf-8');

        let nlIndex: number;
        // Process complete lines only; keep any trailing partial line in the buffer.
        while ((nlIndex = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, nlIndex).trim();
          buffer = buffer.slice(nlIndex + 1);
          if (!line) continue;

          let evt: DockerEvent;
          try {
            evt = JSON.parse(line);
          } catch {
            // Skip malformed lines rather than reject.
            continue;
          }

          const action = evt.Action ?? evt.status;
          if (action === eventName) {
            settle(() => resolve(evt));
            return;
          }
        }
      });

      child.on('error', (err: Error) => {
        settle(() => reject(new Error(`docker events errored: ${err.message}`)));
      });

      child.on('close', (code: number | null, signal: NodeJS.Signals | null) => {
        // If we already resolved/rejected (e.g. matched then SIGTERM'd ourselves),
        // ignore the close. Otherwise treat an unexpected exit as failure.
        if (settled) return;
        if (signal === 'SIGTERM') return;
        settled = true;
        clearTimeout(timer);
        reject(
          new Error(
            `docker events exited unexpectedly (code=${code}, signal=${signal}) before matching "${eventName}"`,
          ),
        );
      });
    });
  }
}

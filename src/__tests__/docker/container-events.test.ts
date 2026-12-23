/**
 * Waiting on Docker events instead of polling.
 *
 * Disruptive (restarts a container), so opt in with DISRUPTIVE_TESTS=true, and name the container with
 * RESTART_TEST_CONTAINER (default: the first running container with a health check).
 */

import { describe, it, expect } from 'vitest';
import { DockerHelper, DockerEventsHelper } from '../../helpers';

const disruptive = process.env.DISRUPTIVE_TESTS === 'true';

describe.runIf(disruptive)('Docker - Container Events', () => {
  it('a restarted container reports start (and healthy, when it has a health check)', async () => {
    const target = process.env.RESTART_TEST_CONTAINER
      ? DockerHelper.findContainer(process.env.RESTART_TEST_CONTAINER)
      : DockerHelper.getContainers().find(c => c.status.includes('(healthy)')) ?? DockerHelper.getContainers()[0];
    expect(target, 'no container to restart').toBeTruthy();

    // Subscribe before the action, so the event can't fire before the listener is attached
    const started = DockerEventsHelper.waitForEvent({ containerId: target!.id, eventName: 'start', timeoutMs: 60_000, sudo: true });
    const healthy = target!.status.includes('(healthy)')
      ? DockerEventsHelper.waitForEvent({ containerId: target!.id, eventName: 'health_status: healthy', timeoutMs: 120_000, sudo: true })
      : undefined;

    DockerHelper.restart(target!.id);

    expect((await started).Action ?? (await started).status).toBe('start');
    if (healthy) expect((await healthy).Action ?? (await healthy).status).toBe('health_status: healthy');
  }, 150_000);
});

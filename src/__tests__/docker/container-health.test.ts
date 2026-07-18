import { describe, it, expect } from 'vitest';
import { DockerHelper } from '../../helpers';

describe('Docker - Container Health', () => {
  it('should have MQTT broker container running', () => {
    const container = DockerHelper.findContainer('mqtt-broker');

    expect(container).toBeTruthy();
    expect(container?.status).toContain('Up');

    console.log(`MQTT broker is running (${container?.id})`);
  });

  it('should list all running containers', () => {
    const containers = DockerHelper.getContainers();

    expect(containers.length).toBeGreaterThan(0);

    console.log(`\nRunning containers (${containers.length}):`);
    containers.forEach(c => {
      console.log(`  - ${c.name} (${c.image}) - ${c.status}`);
    });
  });

  it('should have all containers in healthy or running state', () => {
    const containers = DockerHelper.getContainers();
    const unhealthyContainers: string[] = [];

    containers.forEach(container => {
      const isHealthy = DockerHelper.isHealthy(container.id);
      if (!isHealthy) {
        unhealthyContainers.push(`${container.name} (${container.id})`);
      }
    });

    if (unhealthyContainers.length > 0) {
      console.error('Unhealthy containers:', unhealthyContainers);
    }

    expect(unhealthyContainers).toHaveLength(0);

    console.log('All containers are healthy');
  });

});

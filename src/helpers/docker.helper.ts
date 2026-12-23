import { ShellHelper } from './shell.helper';
import type { ContainerInfo } from '../types';

/**
 * DockerHelper - Utility for interacting with Docker containers
 */
export class DockerHelper {
  /**
   * Get list of all running containers
   */
  static getContainers(): ContainerInfo[] {
    const output = ShellHelper.exec(
      'docker ps --format "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}|{{.CreatedAt}}"'
    );

    if (!output) {
      return [];
    }

    return output
      .split('\n')
      .filter(Boolean)
      .map(line => {
        const [id, name, image, status, created] = line.split('|');
        return { id, name, image, status, created };
      });
  }

  /**
   * Get all containers including stopped ones
   */
  static getAllContainers(): ContainerInfo[] {
    const output = ShellHelper.exec(
      'docker ps -a --format "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}|{{.CreatedAt}}"'
    );

    if (!output) {
      return [];
    }

    return output
      .split('\n')
      .filter(Boolean)
      .map(line => {
        const [id, name, image, status, created] = line.split('|');
        return { id, name, image, status, created };
      });
  }

  /**
   * Find a container by name pattern
   * @param namePattern - Pattern to match against container name
   */
  static findContainer(namePattern: string): ContainerInfo | null {
    const matches = this.getContainers().filter(c => c.name.includes(namePattern) || c.image.includes(namePattern));
    // `docker ps` also lists containers stuck restarting, e.g. a stale copy that lost its port to the real one
    return matches.find(c => c.status.startsWith('Up')) || matches[0] || null;
  }

  /**
   * Get container by exact ID
   * @param containerId - The container ID
   */
  static getContainer(containerId: string): ContainerInfo | null {
    const containers = this.getAllContainers();
    return containers.find(c => c.id === containerId || c.id.startsWith(containerId)) || null;
  }

  /**
   * Get container logs
   * @param containerId - The container ID or name
   * @param lines - Number of lines to retrieve (default: 100)
   * @param follow - Whether to follow logs (stream) - default: false
   */
  static getLogs(containerId: string, lines: number = 100, follow: boolean = false): string {
    const followFlag = follow ? '-f' : '';
    return ShellHelper.exec(`docker logs --tail ${lines} ${followFlag} ${containerId}`);
  }

  /**
   * Get logs since a specific time
   * @param containerId - The container ID or name
   * @param since - Time period (e.g., "10s", "5m", "1h")
   */
  static getLogsSince(containerId: string, since: string): string {
    return ShellHelper.exec(`docker logs --since ${since} ${containerId}`);
  }

  /**
   * Restart a container
   * @param containerId - The container ID or name
   */
  static restart(containerId: string): void {
    ShellHelper.execSudo(`docker restart ${containerId}`);
  }

  /**
   * Stop a container
   * @param containerId - The container ID or name
   * @param timeout - Timeout in seconds before force kill (default: 10)
   */
  static stop(containerId: string, timeout: number = 10): void {
    ShellHelper.execSudo(`docker stop -t ${timeout} ${containerId}`);
  }

  /**
   * Start a container
   * @param containerId - The container ID or name
   */
  static start(containerId: string): void {
    ShellHelper.execSudo(`docker start ${containerId}`);
  }

  /**
   * Check if container is running
   * @param containerId - The container ID or name
   */
  static isRunning(containerId: string): boolean {
    const result = ShellHelper.execWithResult(`docker ps -q -f id=${containerId}`);
    return result.exitCode === 0 && result.stdout.trim().length > 0;
  }

  /**
   * Check if container is healthy (via health check)
   * @param containerId - The container ID or name
   */
  static isHealthy(containerId: string): boolean {
    try {
      const inspect = ShellHelper.exec(
        `docker inspect --format='{{.State.Health.Status}}' ${containerId}`,
        false
      );
      const healthStatus = inspect.trim();

      // If container has health check
      if (healthStatus && healthStatus !== '<no value>') {
        return healthStatus === 'healthy';
      }

      // If no health check, just check if running
      return this.isRunning(containerId);
    } catch {
      return false;
    }
  }

  /**
   * Get container inspect details
   * @param containerId - The container ID or name
   */
  static inspect<T = any>(containerId: string): T {
    const output = ShellHelper.exec(`docker inspect ${containerId}`);
    const parsed = JSON.parse(output);
    return Array.isArray(parsed) ? parsed[0] : parsed;
  }

  /**
   * Execute a command inside a container
   * @param containerId - The container ID or name
   * @param command - The command to execute
   */
  static exec(containerId: string, command: string): string {
    return ShellHelper.exec(`docker exec ${containerId} ${command}`);
  }

  /**
   * Wait for container to be healthy
   * @param containerId - The container ID or name
   * @param timeoutMs - Maximum time to wait (default: 30000ms)
   */
  static async waitForHealthy(containerId: string, timeoutMs: number = 30000): Promise<void> {
    await ShellHelper.waitFor(() => this.isHealthy(containerId), timeoutMs);
  }

  /**
   * Wait for specific text to appear in container logs
   * @param containerId - The container ID or name
   * @param text - Text to search for
   * @param timeoutMs - Maximum time to wait (default: 30000ms)
   */
  static async waitForLogText(containerId: string, text: string, timeoutMs: number = 30000): Promise<void> {
    await ShellHelper.waitFor(() => {
      const logs = this.getLogs(containerId, 500);
      return logs.includes(text);
    }, timeoutMs);
  }

  /**
   * Get container uptime in seconds
   * @param containerId - The container ID or name
   */
  static getUptime(containerId: string): number {
    const startedAt = ShellHelper.exec(
      `docker inspect --format='{{.State.StartedAt}}' ${containerId}`
    );
    const startTime = new Date(startedAt).getTime();
    const now = Date.now();
    return Math.floor((now - startTime) / 1000);
  }
}

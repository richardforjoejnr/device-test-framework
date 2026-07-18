import { DockerHelper } from './docker.helper';

/**
 * Test condition helpers for conditional test execution
 *
 * Devices in a lab fleet run different sets of containers. These helpers let
 * tests declare what they need and skip cleanly when the device doesn't
 * satisfy it:
 *
 *   describe.skipIf(requireContainer('mongo'))('Mongo tests', ...)
 */

interface ContainerCondition {
  exists: boolean;
  containerId?: string;
  reason?: string;
}

const containerCache = new Map<string, ContainerCondition>();

/**
 * Check if a container exists on the device
 */
export function checkContainer(containerNamePattern: string): ContainerCondition {
  if (containerCache.has(containerNamePattern)) {
    return containerCache.get(containerNamePattern)!;
  }

  try {
    const container = DockerHelper.findContainer(containerNamePattern);

    if (container) {
      const condition: ContainerCondition = {
        exists: true,
        containerId: container.id,
      };
      containerCache.set(containerNamePattern, condition);
      return condition;
    } else {
      const condition: ContainerCondition = {
        exists: false,
        reason: `Container '${containerNamePattern}' not found`,
      };
      containerCache.set(containerNamePattern, condition);
      return condition;
    }
  } catch (error) {
    const condition: ContainerCondition = {
      exists: false,
      reason: error instanceof Error ? error.message : String(error),
    };
    containerCache.set(containerNamePattern, condition);
    return condition;
  }
}

/**
 * Check if a container does NOT exist (for use with describe.skipIf)
 *
 * @example
 * describe.skipIf(requireContainer('mongo'))('Mongo Tests', () => {
 *   it('should work', () => {
 *     // Only runs if container exists
 *   });
 * });
 */
export function requireContainer(containerNamePattern: string): boolean {
  const condition = checkContainer(containerNamePattern);

  if (!condition.exists) {
    console.log(`⚠️  Skipping tests - ${condition.reason}`);
    return true; // Skip the tests
  } else {
    console.log(`✓ Container '${containerNamePattern}' found (${condition.containerId})`);
    return false; // Don't skip
  }
}

/**
 * Clear the container cache (useful for testing)
 */
export function clearContainerCache() {
  containerCache.clear();
}

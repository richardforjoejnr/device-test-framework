/**
 * Device information utilities
 */

import { readFileSync } from 'fs';
import { ShellHelper } from '../helpers/shell.helper.js';

export class DeviceInfoError extends Error {
  constructor(message: string, public cause?: Error) {
    super(message);
    this.name = 'DeviceInfoError';
  }
}

/**
 * Get the MAC address of the primary network interface
 *
 * Attempts to detect MAC address by trying common interface names:
 * - Gen2 devices: eth0
 * - Gen3 devices: wan
 *
 * When running in a container, uses ShellHelper.execOnHost to access host's network namespace.
 *
 * @returns MAC address in format "00:11:22:33:44:55"
 */
export function getDeviceMacAddress(): string {
  try {
    // Try common interface names (Gen2 + Gen3)
    const commonInterfaces = [
      'eth0',   // Gen2 LAN (primary)
      'wan',    // Gen3 WAN (primary)
    ];

    for (const iface of commonInterfaces) {
      try {
        let mac: string;

        // Check if we're in a container
        const isContainer = ShellHelper.isInContainer();

        if (isContainer) {
          // Use ShellHelper to execute on host (doesn't need user context for reading files)
          mac = ShellHelper.execOnHost(`cat /sys/class/net/${iface}/address`, '').trim();
        } else {
          // Read directly from local filesystem
          mac = readFileSync(`/sys/class/net/${iface}/address`, 'utf-8').trim();
        }

        if (mac && isValidMacAddress(mac)) {
          return mac;
        }
      } catch {
        // Interface not found, try next
      }
    }

    throw new DeviceInfoError(
      'Could not detect device MAC address. No valid network interface found (tried: eth0, wan).'
    );
  } catch (error) {
    if (error instanceof DeviceInfoError) {
      throw error;
    }
    throw new DeviceInfoError(
      `Failed to get device MAC address: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof Error ? error : undefined
    );
  }
}

/**
 * Validate MAC address format
 */
function isValidMacAddress(mac: string): boolean {
  // Check format: xx:xx:xx:xx:xx:xx or xx-xx-xx-xx-xx-xx
  const macRegex = /^([0-9a-f]{2}[:-]){5}([0-9a-f]{2})$/i;
  return macRegex.test(mac);
}

/**
 * Get device MAC address with fallback to environment variable
 *
 * Order of precedence:
 * 1. Provided MAC address parameter
 * 2. DEVICE_ID environment variable
 * 3. Auto-detect from network interface
 *
 * @param mac - Optional MAC address to use
 */
export function resolveDeviceMacAddress(mac?: string): string {
  if (mac) {
    if (!isValidMacAddress(mac)) {
      throw new DeviceInfoError(`Invalid MAC address format: ${mac}`);
    }
    return mac;
  }

  const envMac = process.env.DEVICE_ID;
  if (envMac) {
    if (!isValidMacAddress(envMac)) {
      throw new DeviceInfoError(
        `Invalid MAC address in DEVICE_ID env var: ${envMac}`
      );
    }
    return envMac;
  }

  return getDeviceMacAddress();
}

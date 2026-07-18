import { execSync } from 'child_process';

export interface ShellResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * ShellHelper - Execute shell commands directly on the device
 *
 * Execute commands directly since tests run ON the device (via self-hosted runner).
 */
export class ShellHelper {
  /**
   * Execute a shell command on the device
   * @param command - The command to execute
   * @param throwOnError - Whether to throw on non-zero exit code (default: true)
   * @returns The stdout as a string
   */
  static exec(command: string, throwOnError: boolean = true): string {
    try {
      const output = execSync(command, {
        encoding: 'utf-8',
        stdio: 'pipe',
        timeout: 30000,
        shell: '/bin/bash',
      });
      return output.trim();
    } catch (error: any) {
      if (throwOnError) {
        const errorMessage = error.stderr?.toString() || error.message;
        throw new Error(`Command failed: ${command}\nError: ${errorMessage}`);
      }
      return error.stdout?.toString()?.trim() || '';
    }
  }

  /**
   * Execute a command with sudo 
   * @param command - The command to execute (without 'sudo' prefix)
   */
  static execSudo(command: string): string {
    const hasSudo = this.test('which sudo');

    if (hasSudo) {
      return this.exec(`sudo ${command}`);
    } else {
      return this.exec(command);
    }
  }

  /**
   * Test if a command succeeds (returns true/false, doesn't throw)
   * @param command - The command to test
   */
  static test(command: string): boolean {
    try {
      execSync(command, { stdio: 'ignore', timeout: 5000 });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Execute a command and return full result with exit code
   * @param command - The command to execute
   */
  static execWithResult(command: string): ShellResult {
    try {
      const stdout = execSync(command, {
        encoding: 'utf-8',
        stdio: 'pipe',
        timeout: 30000,
      });
      return {
        stdout: stdout.trim(),
        stderr: '',
        exitCode: 0,
      };
    } catch (error: any) {
      return {
        stdout: error.stdout?.toString()?.trim() || '',
        stderr: error.stderr?.toString()?.trim() || error.message,
        exitCode: error.status || 1,
      };
    }
  }

  /**
   * Check if a file exists
   * @param path - The file path to check
   */
  static fileExists(path: string): boolean {
    return this.test(`test -f "${path}"`);
  }

  /**
   * Check if a directory exists
   * @param path - The directory path to check
   */
  static dirExists(path: string): boolean {
    return this.test(`test -d "${path}"`);
  }

  /**
   * Read a file's contents
   * @param path - The file path to read
   */
  static readFile(path: string): string {
    return this.exec(`cat "${path}"`);
  }

  /**
   * Read JSON file and parse it
   * @param path - The JSON file path
   */
  static readJson<T = any>(path: string): T {
    const content = this.readFile(path);
    return JSON.parse(content);
  }

  /**
   * Execute a command on the host system (from within a container)
   * Requires the container to run with --privileged flag
   * @param command - The command to execute on the host
   * @param asUser - Optional user to run command as (default: device)
   */
  static execOnHost(command: string, asUser: string = 'device'): string {
    try {
      if (asUser) {
        const encodedCmd = Buffer.from(command).toString('base64');
        const nsenterCmd = `nsenter -t 1 -m -u -n -i su - ${asUser} -c "echo ${encodedCmd} | base64 -d | sh"`;
        return this.exec(nsenterCmd, false);
      } else {
        const nsenterCmd = `nsenter -t 1 -m -u -n -i sh -c ${JSON.stringify(command)}`;
        return this.exec(nsenterCmd, false);
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      throw new Error(`Unable to execute command on host: ${errorMsg}. Ensure container runs with --privileged flag and util-linux is installed.`);
    }
  }

  /**
   * Check if we're running inside a container
   */
  static isInContainer(): boolean {
    try {
      // Check for .dockerenv file
      if (this.fileExists('/.dockerenv')) {
        return true;
      }
      const cgroup = this.exec('cat /proc/1/cgroup', false);
      return cgroup.includes('docker') || cgroup.includes('containerd') || cgroup.includes('kubepods');
    } catch {
      return false;
    }
  }

  /**
   * Wait for a condition to be true
   * @param condition - Function that returns true when condition is met
   * @param timeoutMs - Maximum time to wait in milliseconds
   * @param intervalMs - Check interval in milliseconds
   */
  static async waitFor(
    condition: () => boolean | Promise<boolean>,
    timeoutMs: number = 30000,
    intervalMs: number = 1000
  ): Promise<void> {
    const startTime = Date.now();

    while (Date.now() - startTime < timeoutMs) {
      const result = await condition();
      if (result) {
        return;
      }
      await new Promise(resolve => setTimeout(resolve, intervalMs));
    }

    throw new Error(`Timeout waiting for condition after ${timeoutMs}ms`);
  }
}

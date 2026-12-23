import { execSync } from 'child_process';
import { userInfo } from 'os';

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
  /** Output kept from a command. Node's execSync default (1 MB) is less than some service logs */
  static readonly MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

  /**
   * Execute a shell command on the device
   * @param command - The command to execute
   * @param throwOnError - Whether to throw on non-zero exit code (default: true)
   * @param timeoutMs - How long the command may run (default: 30 s)
   * @returns The stdout as a string
   */
  static exec(command: string, throwOnError: boolean = true, timeoutMs: number = 30000): string {
    try {
      const output = execSync(command, {
        encoding: 'utf-8',
        stdio: 'pipe',
        timeout: timeoutMs,
        shell: '/bin/bash',
        // Node's default (1 MB) cuts larger output short, and the catch below would then return only the part that fitted
        maxBuffer: ShellHelper.MAX_OUTPUT_BYTES,
      });
      return output.trim();
    } catch (error: any) {
      if (throwOnError) {
        const errorMessage = error.stderr?.toString() || error.message;
        throw new Error(`Command failed: ${command}\nError: ${errorMessage}`, { cause: error });
      }
      return error.stdout?.toString()?.trim() || '';
    }
  }

  private static sudoCache: boolean | undefined;

  /**
   * Whether commands need (and can use) sudo: not already root, and sudo works without a password prompt.
   * Cached for the run. In the privileged test container the tests run as root, so this is false there.
   */
  static canSudo(): boolean {
    if (this.sudoCache === undefined) this.sudoCache = userInfo().uid !== 0 && this.test('sudo -n true');
    return this.sudoCache;
  }

  /**
   * Execute a command with sudo when it's needed and available, otherwise directly (e.g. as root in the test
   * container, or as a user in the docker group on a workstation)
   * @param command - The command to execute (without 'sudo' prefix)
   */
  static execSudo(command: string): string {
    return this.exec(this.canSudo() ? `sudo -n ${command}` : command);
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
   * @param timeoutMs - How long the command may run (default: 30 s)
   */
  static execWithResult(command: string, timeoutMs: number = 30000): ShellResult {
    try {
      const stdout = execSync(command, {
        encoding: 'utf-8',
        stdio: 'pipe',
        timeout: timeoutMs,
        maxBuffer: ShellHelper.MAX_OUTPUT_BYTES,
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
   * Execute a command on the host system.
   *
   * From inside the test container (run with --privileged --pid=host) it enters the host's namespaces with nsenter.
   * When the tests run directly on the host (e.g. iterating locally on the device), it runs the command here instead.
   *
   * @param command - The command to execute on the host
   * @param asUser - User to run the command as (default: device); '' runs it as root (via sudo -n when needed)
   * @param timeoutMs - How long the command may run (default: 30 s)
   * @returns the command's output, or '' if it fails (use execWithResult when the exit code matters)
   */
  static execOnHost(command: string, asUser: string = 'device', timeoutMs: number = 30000): string {
    if (!this.isInContainer()) return this.execHere(command, asUser, timeoutMs);
    // Passed base64-encoded, so the container's shell doesn't expand $, $(...) or backticks before the
    // command reaches the host
    const script = this.encodedScript(command);
    const onHost = asUser ? `su - ${asUser} -c "${script}"` : `sh -c "${script}"`;
    return this.exec(`nsenter -t 1 -m -u -n -i ${onHost}`, false, timeoutMs);
  }

  private static encodedScript(command: string): string {
    return `echo ${Buffer.from(command).toString('base64')} | base64 -d | sh`;
  }

  private static execHere(command: string, asUser: string, timeoutMs: number): string {
    const script = this.encodedScript(command);
    const user = userInfo().username;
    if (asUser) {
      return this.exec(user === asUser ? script : `su - ${asUser} -c "${script}"`, false, timeoutMs);
    }
    const asRoot = user !== 'root' && this.test('sudo -n true');
    return this.exec(asRoot ? `sudo -n sh -c "${script}"` : script, false, timeoutMs);
  }

  private static inContainerCache: boolean | undefined;

  /**
   * Check if we're running inside a container (cached for the run)
   */
  static isInContainer(): boolean {
    if (this.inContainerCache === undefined) this.inContainerCache = this.detectContainer();
    return this.inContainerCache;
  }

  private static detectContainer(): boolean {
    try {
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

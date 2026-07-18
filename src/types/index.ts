/**
 * Container information from Docker
 */
export interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  created: string;
}

/**
 * Parsed log entry
 */
export interface LogEntry {
  timestamp: number;
  level: string;
  component: string;
  message: string;
  raw: string;
  [key: string]: any;
}

/**
 * Shell execution result
 */
export interface ShellResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

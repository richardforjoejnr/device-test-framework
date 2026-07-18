/**
 * GitHub API utility for fetching bundle manifests + workflow run status
 *
 * The deployment pipeline stores a manifest per released bundle version in a
 * GitHub repository (manifests/<version>/core.json + optional.json). These
 * helpers fetch those manifests and poll deployment workflow runs.
 *
 * Configure the repository via env vars:
 * - MANIFEST_REPO_OWNER (e.g. "your-org")
 * - MANIFEST_REPO_NAME  (e.g. "device-deployments")
 */

const GITHUB_API_BASE = 'https://api.github.com';
const REPO_OWNER = process.env.MANIFEST_REPO_OWNER || 'your-org';
const REPO_NAME = process.env.MANIFEST_REPO_NAME || 'device-deployments';

export interface BundleArtifact {
  meta: {
    id?: string;
    name?: string;
    artifact?: string;
    values?: {
      version?: string;
      updateConfig?: boolean;
      [key: string]: any;
    };
    [key: string]: any;
  };
  version: string;
  mechanism: string;
}

export interface CoreManifest {
  bookworm?: BundleArtifact[];
  buster?: BundleArtifact[];
  jessie?: BundleArtifact[];
  [key: string]: BundleArtifact[] | undefined;
}

export interface OptionalModule {
  dependencies: string[];
  modules: BundleArtifact[];
}

export interface OptionalManifest {
  bookworm?: {
    [moduleName: string]: OptionalModule;
  };
  buster?: {
    [moduleName: string]: OptionalModule;
  };
  jessie?: {
    [moduleName: string]: OptionalModule;
  };
  [key: string]: {
    [moduleName: string]: OptionalModule;
  } | undefined;
}

export interface BundleManifests {
  core?: CoreManifest;
  optional?: OptionalManifest;
}

export class GitHubApiError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: any
  ) {
    super(message);
    this.name = 'GitHubApiError';
  }
}

export type GitHubWorkflowRunStatus = 'queued' | 'in_progress' | 'completed';
export type GitHubWorkflowRunConclusion =
  | 'success'
  | 'failure'
  | 'cancelled'
  | 'timed_out'
  | 'action_required'
  | 'neutral'
  | 'skipped'
  | 'stale'
  | null;

export interface GitHubWorkflowRun {
  id: number;
  name?: string;
  run_number?: number;
  event?: string;
  status: GitHubWorkflowRunStatus;
  conclusion: GitHubWorkflowRunConclusion;
  html_url?: string;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

/**
 * Internal: fetch wrapper with GitHub headers
 */
async function githubFetch(
  url: string,
  token?: string,
  init?: RequestInit
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.v3+json',
    ...(init?.headers as Record<string, string> | undefined),
  };

  const finalToken = token || process.env.GITHUB_TOKEN;
  if (finalToken) {
    headers.Authorization = `Bearer ${finalToken}`;
  }

  return fetch(url, { ...init, headers });
}

/**
 * Fetch a manifest file from GitHub
 */
async function fetchManifest(
  version: string,
  manifestType: 'core' | 'optional',
  token?: string
): Promise<any | null> {
  const url = `${GITHUB_API_BASE}/repos/${REPO_OWNER}/${REPO_NAME}/contents/manifests/${version}/${manifestType}.json`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github.raw+json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const response = await fetch(url, { headers });

    // 404 is acceptable for optional.json - it might not exist
    if (response.status === 404 && manifestType === 'optional') {
      return null;
    }

    if (!response.ok) {
      const errorBody = await response.text();
      throw new GitHubApiError(
        `Failed to fetch ${manifestType}.json: ${response.status} ${response.statusText}`,
        response.status,
        errorBody
      );
    }

    const data = await response.json();
    return data;
  } catch (error) {
    if (error instanceof GitHubApiError) {
      throw error;
    }
    throw new GitHubApiError(
      `Network error fetching ${manifestType}.json: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/**
 * Fetch bundle manifests for a specific version
 */
export async function fetchBundleManifests(
  version: string,
  token?: string
): Promise<BundleManifests> {
  const githubToken = token || process.env.GITHUB_TOKEN;

  if (!githubToken) {
    throw new GitHubApiError(
      'GitHub token is required. Provide it as a parameter or set the GITHUB_TOKEN environment variable.'
    );
  }

  const [core, optional] = await Promise.all([
    fetchManifest(version, 'core', githubToken),
    fetchManifest(version, 'optional', githubToken),
  ]);

  return {
    core: core || undefined,
    optional: optional || undefined,
  };
}

/**
 * Get artifacts for a specific OS version from core manifest
 */
export async function getCoreArtifacts(
  version: string,
  osVersion: 'bookworm' | 'buster' | 'jessie',
  token?: string
): Promise<BundleArtifact[] | undefined> {
  const manifests = await fetchBundleManifests(version, token);
  return manifests.core?.[osVersion];
}

/**
 * Get optional modules for a specific OS version
 */
export async function getOptionalModules(
  version: string,
  osVersion: 'bookworm' | 'buster' | 'jessie',
  token?: string
): Promise<Record<string, OptionalModule> | undefined> {
  const manifests = await fetchBundleManifests(version, token);
  return manifests.optional?.[osVersion];
}

/**
 * Get a specific optional module
 */
export async function getOptionalModule(
  version: string,
  osVersion: 'bookworm' | 'buster' | 'jessie',
  moduleName: string,
  token?: string
): Promise<OptionalModule | undefined> {
  const modules = await getOptionalModules(version, osVersion, token);
  return modules?.[moduleName];
}

/**
 * Check if a bundle version exists
 */
export async function bundleExists(version: string, token?: string): Promise<boolean> {
  try {
    const manifests = await fetchBundleManifests(version, token);
    return manifests.core !== undefined;
  } catch (error) {
    if (error instanceof GitHubApiError && error.statusCode === 404) {
      return false;
    }
    throw error;
  }
}

/**
 * Fetch a GitHub Actions workflow run by run id
 *
 * @param runId - actions run id
 * @param token - Optional GitHub token (falls back to GITHUB_TOKEN)
 */
export async function getWorkflowRun(
  runId: number | string,
  token?: string
): Promise<GitHubWorkflowRun> {
  const url = `${GITHUB_API_BASE}/repos/${REPO_OWNER}/${REPO_NAME}/actions/runs/${runId}`;

  const response = await githubFetch(url, token);
  if (!response.ok) {
    const errorBody = await response.text();
    throw new GitHubApiError(
      `Failed to fetch workflow run ${runId}: ${response.status} ${response.statusText}`,
      response.status,
      errorBody
    );
  }

  return (await response.json()) as GitHubWorkflowRun;
}

/**
 * Sleep helper (ms)
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Poll a workflow run until it is completed, then return the final run payload
 *
 * @param runId - actions run id
 * @param options - polling options
 */
export async function pollWorkflowRunUntilComplete(
  runId: number | string,
  options?: {
    token?: string;
    pollIntervalMs?: number; // default 5 mins
    timeoutMs?: number; // default 50 mins (deployment can take longer)
    onPoll?: (run: GitHubWorkflowRun) => void;
  }
): Promise<GitHubWorkflowRun> {
  const pollIntervalMs = options?.pollIntervalMs ?? 5 * 60_000;
  const timeoutMs = options?.timeoutMs ?? 50 * 60_000;

  const startedAt = Date.now();

  // Wait for the workflow run to exist (avoid 404)
  let run = await waitForWorkflowRunExists(runId, { token: options?.token, pollIntervalMs: 3000, timeoutMs: 60000 });
  options?.onPoll?.(run);

  // Now poll for completion
  let consecutiveErrors = 0;
  const maxConsecutiveErrors = 3;

  while (run.status !== 'completed') {
    if (Date.now() - startedAt > timeoutMs) {
      throw new GitHubApiError(
        `Timed out waiting for workflow run ${runId} to complete after ${timeoutMs}ms`
      );
    }

    await sleep(pollIntervalMs);

    try {
      run = await getWorkflowRun(runId, options?.token);
      consecutiveErrors = 0; // Reset on success
      options?.onPoll?.(run);
    } catch (error) {
      consecutiveErrors++;

      // If we've had too many consecutive errors, give up
      if (consecutiveErrors >= maxConsecutiveErrors) {
        throw new GitHubApiError(
          `Failed to poll workflow run ${runId} after ${maxConsecutiveErrors} consecutive errors. Last error: ${error instanceof Error ? error.message : String(error)}`
        );
      }

      // Log the error but continue polling
      console.warn(`Warning: Failed to fetch workflow run (attempt ${consecutiveErrors}/${maxConsecutiveErrors}): ${error instanceof Error ? error.message : String(error)}`);
      console.warn('Retrying after next poll interval...');
    }
  }
  return run;
}

/**
 * Poll for a GitHub Actions workflow run until it exists (does not return 404)
 *
 * @param runId - actions run id
 * @param options - polling options
 *   - token: GitHub token
 *   - pollIntervalMs: interval between polls (default 3s)
 *   - timeoutMs: max time to wait (default 60s)
 */
export async function waitForWorkflowRunExists(
  runId: number | string,
  options?: {
    token?: string;
    pollIntervalMs?: number;
    timeoutMs?: number;
  }
): Promise<GitHubWorkflowRun> {
  const pollIntervalMs = options?.pollIntervalMs ?? 3000;
  const timeoutMs = options?.timeoutMs ?? 60000;
  const startedAt = Date.now();
  let lastError: any = undefined;
  while (Date.now() - startedAt < timeoutMs) {
    try {
      return await getWorkflowRun(runId, options?.token);
    } catch (error: any) {
      if (error instanceof GitHubApiError && error.statusCode === 404) {
        lastError = error;
        await sleep(pollIntervalMs);
        continue;
      }
      throw error;
    }
  }
  throw lastError || new GitHubApiError(`Timed out waiting for workflow run ${runId} to exist after ${timeoutMs}ms`);
}

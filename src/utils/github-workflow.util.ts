/**
 * GitHub Actions workflow-run polling utilities
 *
 * Used by the deploy-and-test pipeline: after the deployment API triggers a
 * rollout (which runs as a GitHub Actions workflow), these helpers poll the
 * run until it completes.
 *
 * Configure the repository that hosts the deployment workflow via env vars:
 * - DEPLOY_REPO_OWNER (e.g. "your-org")
 * - DEPLOY_REPO_NAME  (e.g. "device-deployments")
 */

const GITHUB_API_BASE = 'https://api.github.com';
const REPO_OWNER = process.env.DEPLOY_REPO_OWNER || 'your-org';
const REPO_NAME = process.env.DEPLOY_REPO_NAME || 'device-deployments';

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

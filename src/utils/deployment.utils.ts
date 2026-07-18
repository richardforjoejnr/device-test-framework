/**
 * Deployment utility that
 */

import { getCloudToken } from './cloud-auth.utils.js';
import { createRollout, CreateRolloutInput } from './deployment-api.utils.js';
import { pollWorkflowRunUntilComplete, GitHubWorkflowRun } from './github-workflow.util.js';

export class DeploymentError extends Error {
  constructor(message: string, public cause?: any) {
    super(message);
    this.name = 'DeploymentError';
  }
}

export interface DeploymentResult {
  rolloutId?: string;
  githubRunUrl?: string;
  githubRun?: GitHubWorkflowRun;
  outcome: 'success' | 'failure' | 'unknown';
}

/**
 * Deploy and wait for completion
 *
 * Inputs typically come from workflow_dispatch or pipeline inputs:
 * - deviceId
 * - softwareVersion
 * - configId
 *
 */
export async function deployDeviceAndWait(input: {
  deviceId: string;
  softwareVersion: string;
  configId: string;
  useProxy?: boolean;
  optionalModules?: string[];

  cloudAuthBaseUrl?: string;
  deploymentApiBaseUrl?: string;
  githubToken?: string;

  pollIntervalMs?: number;
  timeoutMs?: number;

}): Promise<DeploymentResult> {
  const deployment: CreateRolloutInput = {
    device_id: input.deviceId,
    use_proxy: input.useProxy ?? true,
    software_version: input.softwareVersion,
    optional_modules: input.optionalModules ?? [],
    config: { id: input.configId },
  };

  // 1) Get Cloud token
  console.log('Authenticating with Cloud...');
  const cloudToken = await getCloudToken({
    baseUrl: input.cloudAuthBaseUrl,
  });
  console.log('Cloud authentication successful');

  // 2) Create rollout
  console.log('Creating rollout...');
  const rolloutResp = await createRollout(cloudToken, deployment, input.deploymentApiBaseUrl);
  const runId = rolloutResp?.data?.id;
  const rolloutId = rolloutResp?.data?.id;
  const githubRunUrl = rolloutResp?.data?.attributes?.url;

  if (!runId) {
    throw new DeploymentError(
      'No run ID returned from rollout creation',
      { rolloutResponse: rolloutResp }
    );
  }

  console.log(`Rollout created successfully`);
  console.log(`   Run ID: ${runId}`);
  console.log(`   GitHub URL: ${githubRunUrl}`);

  // 3) Poll GitHub workflow run
  console.log(`Waiting for deployment workflow to complete...`);
  const githubRun = await pollWorkflowRunUntilComplete(runId, {
    token: input.githubToken,
    pollIntervalMs: input.pollIntervalMs,
    timeoutMs: input.timeoutMs,
    onPoll: (run) => {
      console.log(`   Status: ${run.status} | Conclusion: ${run.conclusion || 'pending'}`);
    },
  });

  const outcome: DeploymentResult['outcome'] =
    githubRun.status === 'completed'
      ? githubRun.conclusion === 'success'
        ? 'success'
        : 'failure'
      : 'unknown';

  // Only continue if deployment succeeded
  if (outcome !== 'success') {
    throw new DeploymentError(
      `Deployment failed with outcome: ${outcome}\n` +
      `Status: ${githubRun.status}\n` +
      `Conclusion: ${githubRun.conclusion || 'N/A'}\n` +
      `View logs: ${githubRunUrl}`,
      { githubRun }
    );
  }

  return {
    rolloutId,
    githubRunUrl,
    githubRun,
    outcome,
  };
}

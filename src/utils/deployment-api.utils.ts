/**
 * Device Deployment API (rollout) utility
 */

export class DeploymentApiError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: any
  ) {
    super(message);
    this.name = 'DeploymentApiError';
  }
}

export interface CreateRolloutInput {
  device_id: string; // "00:11:22:33:44:55"
  use_proxy: boolean;
  software_version: string; // "108.0.0"
  optional_modules: string[];
  config: { id: string };
}

export interface CreateRolloutResponse {
  data: {
    type: string; // "rollout"
    id: string; // "21629123151"
    attributes?: {
      url?: string; // github run url
      [key: string]: any;
    };
  };
}

const DEFAULT_DEPLOYMENT_API_BASE_URL =
  'https://deployments.example.com';

async function safeReadBody(response: Response): Promise<any> {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return text;
  }
}

/**
 * Create a rollout
 *
 * @param cloudToken - Bearer token from Cloud auth
 * @param deployment - deployment payload (device_id, software_version, config.id, etc.)
 * @param baseUrl - override base url if needed
 */
export async function createRollout(
  cloudToken: string,
  deployment: CreateRolloutInput,
  baseUrl?: string
): Promise<CreateRolloutResponse> {
  if (!cloudToken) {
    throw new DeploymentApiError('Cloud token is required to create a rollout.');
  }

  const finalBaseUrl = baseUrl ?? process.env.DEPLOYMENT_API_BASE_URL ?? DEFAULT_DEPLOYMENT_API_BASE_URL;
  const url = `${finalBaseUrl.replace(/\/$/, '')}/v1/rollouts`;

  const requestBody = {
    data: {
      type: 'rollouts',
      attributes: {
        deployment: [deployment],
      },
    },
  };

  console.log(`Calling deployment API: ${url}`);
  console.log(`Request payload:`, JSON.stringify(deployment, null, 2));

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cloudToken}`,
    },
    body: JSON.stringify(requestBody),
  });

  console.log(`Response status: ${response.status} ${response.statusText}`);

  if (!response.ok) {
    const body = await safeReadBody(response);
    console.error(`API Error Response:`, body);
    throw new DeploymentApiError(
      `Failed to create rollout: ${response.status} ${response.statusText}`,
      response.status,
      body
    );
  }

  const responseBody = await response.json();
  console.log(`API Success Response:`, JSON.stringify(responseBody, null, 2));

  return responseBody as CreateRolloutResponse;
}

/**
 * Cloud API utility for authentication
 */

export class CloudAuthError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: any
  ) {
    super(message);
    this.name = 'CloudAuthError';
  }
}

export interface CloudAuthResponse {
  accessToken: string;
}

const DEFAULT_CLOUD_AUTH_BASE_URL = 'https://auth.example.com';

async function safeReadBody(response: Response): Promise<any> {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return text;
  }
}

/**
 * Get Cloud access token
 *
 * Uses env vars by default:
 * - PORTAL_USERNAME
 * - PORTAL_PASSWORD
 *
 * @param options.email - portal email/username
 * @param options.password - portal password
 * @param options.baseUrl - cloud base url
 * @param options.portalBearerToken - optional Bearer token if required by your gateway (kept here for compatibility)
 */
export async function getCloudToken(options?: {
  email?: string;
  password?: string;
  baseUrl?: string;
  portalBearerToken?: string; // optional: if your environment still requires it
}): Promise<string> {
  const baseUrl = options?.baseUrl ?? process.env.CLOUD_AUTH_BASE_URL ?? DEFAULT_CLOUD_AUTH_BASE_URL;

  const email = options?.email ?? process.env.PORTAL_USERNAME;
  const password = options?.password ?? process.env.PORTAL_PASSWORD;

  if (!email || !password) {
    throw new CloudAuthError(
      'Missing portal credentials. Provide email/password or set PORTAL_USERNAME and PORTAL_PASSWORD.'
    );
  }

  const url = `${baseUrl.replace(/\/$/, '')}/authentication`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const bearer = options?.portalBearerToken ?? process.env.PORTAL_BEARER_TOKEN;
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      strategy: 'local',
      email,
      password,
    }),
  });

  if (!response.ok) {
    const body = await safeReadBody(response);
    throw new CloudAuthError(
      `Failed to authenticate to Cloud: ${response.status} ${response.statusText}`,
      response.status,
      body
    );
  }

  const data = (await response.json()) as CloudAuthResponse;

  if (!data?.accessToken) {
    throw new CloudAuthError('Cloud auth response missing accessToken', response.status, data);
  }

  return data.accessToken;
}

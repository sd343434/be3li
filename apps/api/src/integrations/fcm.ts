import { createSign } from 'node:crypto';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri: string;
}

/** Reads the service-account file pasted in the panel; null when it is not one. */
export function parseServiceAccount(json: string): ServiceAccount | null {
  try {
    const a = JSON.parse(json) as Partial<ServiceAccount>;
    if (typeof a.project_id !== 'string' || typeof a.client_email !== 'string' || typeof a.private_key !== 'string' || !a.private_key.includes('PRIVATE KEY')) return null;
    return { project_id: a.project_id, client_email: a.client_email, private_key: a.private_key, token_uri: typeof a.token_uri === 'string' ? a.token_uri : 'https://oauth2.googleapis.com/token' };
  } catch {
    return null;
  }
}

const b64 = (value: object | Buffer) => (Buffer.isBuffer(value) ? value : Buffer.from(JSON.stringify(value))).toString('base64url');
const tokens = new Map<string, { token: string; until: number }>();

/** A short-lived Google access token for sending messages, kept until shortly before it expires. */
export async function fcmAccessToken(account: ServiceAccount): Promise<string> {
  const cacheKey = `${account.client_email}:${account.private_key.length}:${account.token_uri}`;
  const cached = tokens.get(cacheKey);
  if (cached && cached.until > Date.now()) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: account.token_uri, iat: now, exp: now + 3600 })}`;
  const assertion = `${unsigned}.${b64(createSign('RSA-SHA256').update(unsigned).sign(account.private_key))}`;
  const response = await fetch(account.token_uri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !body.access_token) throw new Error(`Google refused the service account: ${body.error_description ?? response.status}`);
  tokens.set(cacheKey, { token: body.access_token, until: Date.now() + ((body.expires_in ?? 3600) - 120) * 1000 });
  return body.access_token;
}

export type FcmResult = 'sent' | 'gone' | 'failed';

/** Sends one notification to one device. `gone` means the device no longer has the app: forget its token. */
export async function fcmSend(account: ServiceAccount, deviceToken: string, message: { title: string; body: string; data: Record<string, string> }): Promise<FcmResult> {
  const base = process.env.FCM_ENDPOINT ?? 'https://fcm.googleapis.com';
  const response = await fetch(`${base}/v1/projects/${account.project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await fcmAccessToken(account)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token: deviceToken, notification: { title: message.title, body: message.body }, data: message.data } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return 'sent';
  return response.status === 404 || response.status === 400 ? 'gone' : 'failed';
}

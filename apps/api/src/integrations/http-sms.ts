import type { SmsIntegrationInput } from '@be3li/shared';

/**
 * Sends one text message through the provider's HTTP API, as set up in the
 * panel. Returns a short note of what the provider answered; throws when it
 * refuses or cannot be reached.
 */
export async function sendHttpSms(config: Required<SmsIntegrationInput>, phone: string, message: string): Promise<string> {
  const values: Record<string, string> = { phone, phone_digits: phone.replace(/^\+/, ''), message, sender: config.sender };
  const fill = (template: string, escape: (v: string) => string) => template.replace(/\{(phone|phone_digits|message|sender)\}/g, (_, name: string) => escape(values[name]));
  const headers: Record<string, string> = {};
  if (config.headerName && config.headerValue) headers[config.headerName] = config.headerValue;
  let body: string | undefined;
  if (config.method === 'POST') {
    if (config.bodyType === 'json') {
      // Inside JSON text the values are escaped as JSON strings (without the surrounding quotes).
      body = fill(config.body, (v) => JSON.stringify(v).slice(1, -1));
      headers['Content-Type'] = 'application/json';
    } else {
      body = fill(config.body, encodeURIComponent);
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
  }
  const response = await fetch(fill(config.url, encodeURIComponent), { method: config.method, headers, body, signal: AbortSignal.timeout(10_000) });
  const text = (await response.text().catch(() => '')).slice(0, 200);
  if (!response.ok) throw new Error(`The SMS provider answered ${response.status}: ${text}`);
  return `The SMS provider answered ${response.status}${text ? `: ${text}` : ''}`;
}

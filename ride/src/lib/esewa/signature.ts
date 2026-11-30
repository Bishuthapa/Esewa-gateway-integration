import { createHmac } from 'node:crypto';

/**
 * eSewa ePay v2 signature: HMAC-SHA256, base64, over "name=value" pairs joined
 * with commas, in the order given by signed_field_names.
 *
 * Used for both directions: signing the payment request, and re-computing the
 * signature of the response eSewa sends back to the success URL.
 *
 * The values must be the exact strings that are sent/received: signing "113"
 * but posting "113.00" fails with ES104 "Invalid payload signature".
 */
export function signFields(fields: Record<string, string>, names: string[]): string {
  const secret = process.env.ESEWA_SECRET_KEY;
  if (!secret) throw new Error('Missing ESEWA_SECRET_KEY environment variable');

  const message = names.map((name) => `${name}=${fields[name]}`).join(',');
  return createHmac('sha256', secret).update(message).digest('base64');
}

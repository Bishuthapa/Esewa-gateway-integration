import { timingSafeEqual } from 'node:crypto';
import { signFields } from './signature';

/** Decoded body of the `data` query parameter eSewa adds to the success URL. */
export type EsewaResult = {
  transaction_code: string;
  status: string;
  total_amount: string; // formatted by eSewa, e.g. "1,130.0"
  transaction_uuid: string;
  product_code: string;
  signed_field_names: string;
  signature: string;
};

/**
 * Fields eSewa's response signature must cover.
 *
 * signed_field_names arrives with the response, so it can't be trusted by itself.
 * /api/payment/initiate gives every browser a valid signature over total_amount,
 * transaction_uuid and product_code. Without this list, that signature could be
 * replayed here with an unsigned status: "COMPLETE" added.
 */
const REQUIRED_SIGNED_FIELDS = [
  'transaction_code',
  'status',
  'total_amount',
  'transaction_uuid',
  'product_code',
  'signed_field_names',
] as const;

/**
 * Decode the base64 `data` parameter and check its signature.
 * Returns null if it can't be decoded, a required field is missing, unsigned or
 * not a string, or the signature doesn't match.
 */
export function decodeAndCheckSignature(data: string): EsewaResult | null {
  let body: Record<string, unknown> | null;
  try {
    body = JSON.parse(Buffer.from(data, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof body?.signed_field_names !== 'string' || typeof body.signature !== 'string') return null;

  const signedNames = body.signed_field_names.split(',');
  if (!REQUIRED_SIGNED_FIELDS.every((name) => signedNames.includes(name))) return null;

  // Only strings: ["113.00"] would sign the same as "113.00", then break the page.
  const fields: Record<string, string> = {};
  for (const name of signedNames) {
    const value = body[name];
    if (typeof value !== 'string') return null;
    fields[name] = value;
  }

  // Recompute over the values exactly as eSewa sent them ("1,130.0" included).
  const expected = Buffer.from(signFields(fields, signedNames), 'base64');
  const received = Buffer.from(body.signature, 'base64');
  // timingSafeEqual throws on different lengths, so check that first.
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;

  // Return only what was signed, never extra fields from the URL.
  return { ...fields, signature: body.signature } as EsewaResult;
}

/** eSewa's amount string ("1,130.0") as a number. */
export const parseEsewaAmount = (amount: string) => Number(amount.replaceAll(',', ''));

export type EsewaStatus = {
  product_code: string;
  transaction_uuid: string;
  total_amount: number;
  /** COMPLETE | PENDING | AMBIGUOUS | NOT_FOUND | CANCELED | FULL_REFUND | PARTIAL_REFUND */
  status: string;
  ref_id: string | null;
};

/** Ask eSewa's status API what happened to a transaction. Null if it can't be asked. */
export async function fetchEsewaStatus(transactionUuid: string, totalAmount: number): Promise<EsewaStatus | null> {
  const base = process.env.ESEWA_STATUS_URL;
  const productCode = process.env.ESEWA_MERCHANT_ID;
  if (!base || !productCode) {
    console.error('Missing ESEWA_STATUS_URL or ESEWA_MERCHANT_ID environment variable');
    return null; // the order stays pending and the page says it couldn't confirm
  }

  const url = new URL('/api/epay/transaction/status/', base);
  url.searchParams.set('product_code', productCode);
  url.searchParams.set('total_amount', String(totalAmount));
  url.searchParams.set('transaction_uuid', transactionUuid);

  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const json = await res.json();
    return typeof json?.status === 'string' ? (json as EsewaStatus) : null;
  } catch {
    return null;
  }
}

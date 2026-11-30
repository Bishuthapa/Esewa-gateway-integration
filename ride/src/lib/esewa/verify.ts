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
 * Decode the base64 `data` parameter and check its signature.
 * Returns null if it can't be decoded or the signature doesn't match,
 * i.e. if it didn't come from eSewa.
 */
export function decodeAndCheckSignature(data: string): EsewaResult | null {
  let body: Record<string, string>;
  try {
    body = JSON.parse(Buffer.from(data, 'base64').toString('utf8'));
  } catch {
    return null;
  }
  if (typeof body?.signed_field_names !== 'string' || typeof body?.signature !== 'string') return null;

  // Recompute over the values exactly as eSewa sent them ("1,130.0" included).
  const expected = Buffer.from(signFields(body, body.signed_field_names.split(',')), 'base64');
  const received = Buffer.from(body.signature, 'base64');
  // timingSafeEqual throws on different lengths, so check that first.
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;

  return body as unknown as EsewaResult;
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

/** Ask eSewa's status API what happened to a transaction. Null if eSewa can't be reached. */
export async function fetchEsewaStatus(transactionUuid: string, totalAmount: number): Promise<EsewaStatus | null> {
  const base = process.env.ESEWA_STATUS_URL;
  const productCode = process.env.ESEWA_MERCHANT_ID;
  if (!base || !productCode) throw new Error('Missing ESEWA_STATUS_URL or ESEWA_MERCHANT_ID environment variable');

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

// Server component: the checks below run on the server before any HTML is sent,
// and the secret key never reaches the browser.
//
// eSewa redirects here with ?data=<base64 JSON>. Anyone can build that URL by hand,
// so nothing is trusted until three checks pass:
//   1. the signature matches (the data really came from eSewa),
//   2. it matches an order this server created, for the amount it charged,
//   3. eSewa's status API confirms the transaction is COMPLETE.
import Link from 'next/link';
import { decodeAndCheckSignature, fetchEsewaStatus, parseEsewaAmount } from '@/lib/esewa/verify';
import { getOrder, markPaid } from '@/lib/orders';

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ data?: string }>;
}) {
  const { data } = await searchParams;

  // 1. Signature
  const result = data ? decodeAndCheckSignature(data) : null;
  if (!result || result.product_code !== process.env.ESEWA_MERCHANT_ID) {
    return <NotConfirmed reason="This payment response could not be verified." />;
  }
  if (result.status !== 'COMPLETE') {
    return <NotConfirmed reason={`eSewa reported the payment as ${result.status}.`} />;
  }

  // 2. Our own order
  const order = getOrder(result.transaction_uuid);
  if (!order) {
    return <NotConfirmed reason="No matching order was found for this payment." />;
  }
  if (parseEsewaAmount(result.total_amount) !== Number(order.totalAmount)) {
    return <NotConfirmed reason="The paid amount does not match the order." />;
  }
  if (order.status === 'PAID') {
    // Already verified once (e.g. the page was reloaded): show it, don't process it again.
    return <Paid transactionUuid={order.transactionUuid} amount={order.totalAmount} refId={order.refId} />;
  }

  // 3. eSewa's status API
  const status = await fetchEsewaStatus(order.transactionUuid, Number(order.totalAmount));
  if (!status) {
    return <NotConfirmed reason="eSewa could not be reached to confirm the payment. Reload this page to try again." />;
  }
  if (status.status !== 'COMPLETE') {
    return <NotConfirmed reason={`eSewa has not confirmed this payment (status: ${status.status}).`} />;
  }

  markPaid(order.transactionUuid, status.ref_id);
  return <Paid transactionUuid={order.transactionUuid} amount={order.totalAmount} refId={status.ref_id ?? undefined} />;
}

function Paid({ transactionUuid, amount, refId }: { transactionUuid: string; amount: string; refId?: string }) {
  return (
    <main className="bg-gradient-to-br from-gray-900 to-gray-800 min-h-screen flex flex-col items-center justify-center gap-6">
      <h1 className="text-4xl font-bold text-green-400">Payment Successful ✅</h1>
      <div className="text-gray-300 text-center space-y-1">
        <p><b>Transaction:</b> {transactionUuid}</p>
        <p><b>Amount:</b> Rs. {amount}</p>
        {refId && <p><b>eSewa reference:</b> {refId}</p>}
        <p><b>Status:</b> verified with eSewa</p>
      </div>
      <Link
        href="/"
        className="mt-6 px-8 py-3 bg-green-500 text-black font-semibold rounded hover:bg-green-400 transition"
      >
        Go to Home
      </Link>
    </main>
  );
}

function NotConfirmed({ reason }: { reason: string }) {
  return (
    <main className="bg-gradient-to-br from-gray-900 to-gray-800 min-h-screen flex flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-3xl font-bold text-red-400">Payment not confirmed</h1>
      <p className="text-gray-300">{reason}</p>
      <Link href="/" className="px-6 py-2 bg-gray-700 text-white rounded hover:bg-gray-600">
        Go to Home
      </Link>
    </main>
  );
}

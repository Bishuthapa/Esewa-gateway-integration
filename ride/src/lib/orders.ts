/**
 * Demo order store, kept in server memory.
 *
 * It exists so the success page can check that a payment matches an order this
 * server created, for the amount it charged, and that it is only accepted once.
 * Orders are lost on restart and aren't shared between server instances:
 * replace this with your database in a real app.
 */
export type Order = {
  transactionUuid: string;
  totalAmount: string; // exactly as signed and sent to eSewa, e.g. "113.00"
  status: 'PENDING' | 'PAID';
  refId?: string;
  createdAt: Date;
};

const globalStore = globalThis as unknown as { __esewaOrders?: Map<string, Order> };
// Kept on globalThis so `next dev` hot reloads don't wipe it.
const orders = (globalStore.__esewaOrders ??= new Map<string, Order>());

export function createOrder(transactionUuid: string, totalAmount: string): Order {
  const order: Order = { transactionUuid, totalAmount, status: 'PENDING', createdAt: new Date() };
  orders.set(transactionUuid, order);
  return order;
}

export function getOrder(transactionUuid: string): Order | undefined {
  return orders.get(transactionUuid);
}

/** Mark an order paid. Returns false if it was already paid (or doesn't exist). */
export function markPaid(transactionUuid: string, refId: string | null): boolean {
  const order = orders.get(transactionUuid);
  if (!order || order.status !== 'PENDING') return false;
  order.status = 'PAID';
  order.refId = refId ?? undefined;
  return true;
}

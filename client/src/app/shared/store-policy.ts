/**
 * Single source for every customer-facing shipping / dispatch / tax promise.
 * Change a value here and every banner, PDP, cart, FAQ and policy page follows.
 * Keep FREE_SHIPPING_THRESHOLD and FLAT_SHIPPING in step with the server's shipping calculation.
 */
export const FREE_SHIPPING_THRESHOLD = 499;
export const FLAT_SHIPPING = 149;

/** Owner to confirm the real SLA; this is the conservative promise from the shipping policy. */
export const DISPATCH_SLA = '1–2 business days';
export const DELIVERY_WINDOW = '3–7 business days';
/** Business days from order to doorstep, matching DELIVERY_WINDOW. Sundays are not business days. */
export const DELIVERY_MIN_DAYS = 3;
export const DELIVERY_MAX_DAYS = 7;

function addBusinessDays(from: Date, days: number): Date {
  const d = new Date(from);
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0) added++;
  }
  return d;
}

/** "Wed, 24 Dec – Mon, 29 Dec" for an order placed now. */
export function estimateDeliveryRange(from: Date = new Date()): string {
  const fmt = (d: Date) => d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${fmt(addBusinessDays(from, DELIVERY_MIN_DAYS))} – ${fmt(addBusinessDays(from, DELIVERY_MAX_DAYS))}`;
}

export const STORE_POLICY = {
  freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
  flatShipping: FLAT_SHIPPING,
  dispatchSla: DISPATCH_SLA,
  deliveryWindow: DELIVERY_WINDOW,
  freeShippingLine: `Free shipping on orders ₹${FREE_SHIPPING_THRESHOLD}+`,
  flatShippingLine: `Orders below ₹${FREE_SHIPPING_THRESHOLD} have a flat ₹${FLAT_SHIPPING} shipping charge.`,
  dispatchLine: `Dispatched within ${DISPATCH_SLA}`,
  taxLine: 'Prices inclusive of GST',
} as const;

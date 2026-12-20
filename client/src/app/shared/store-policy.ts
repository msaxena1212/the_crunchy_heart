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

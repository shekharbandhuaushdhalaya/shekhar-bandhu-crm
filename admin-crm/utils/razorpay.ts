// Razorpay Checkout is a global script the payment button injects on demand, so
// its surface is declared here rather than pulled from a package.
export interface RazorpayPaymentResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  handler: (result: RazorpayPaymentResult) => void | Promise<void>;
  modal?: { ondismiss?: () => void };
}

interface RazorpayCheckout {
  open: () => void;
}

type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayCheckout;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

/** The checkout script, when it loaded. Throws a message the caller can toast. */
export function razorpayCheckout(): RazorpayConstructor {
  const ctor = typeof window === 'undefined' ? undefined : window.Razorpay;
  if (!ctor) throw new Error('Razorpay checkout is unavailable. Reload and try again.');
  return ctor;
}

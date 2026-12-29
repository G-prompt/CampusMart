/** Paystack test keys only. NO wallet balance/ledger access in this module. */
const API = "https://api.paystack.co";

export class PaystackSandboxError extends Error {
  constructor(
    public readonly category: "upstream" | "configuration",
    message: string,
  ) {
    super(message);
  }
}

export function paystackSandboxConfigured(): boolean {
  return (
    !["live","paused"].includes(process.env.CAMPUSMART_WALLET_MODE||"") && process.env.PAYSTACK_SANDBOX_ENABLED === "true" &&
    (process.env.NODE_ENV !== "production" ||
      (process.env.PAYSTACK_HOSTED_TEST === "true" &&
        !!process.env.PAYSTACK_WEBHOOK_SECRET?.startsWith("whsec_"))) &&
    /^sk_test_[A-Za-z0-9]+$/.test(process.env.PAYSTACK_SECRET_KEY || "")
  );
}

export async function paystackRequest<T>(
  path: string,
  init?: { method?: string; body?: unknown },
): Promise<T> {
  const key = process.env.PAYSTACK_SECRET_KEY || "";
  if (!paystackSandboxConfigured())
    throw new PaystackSandboxError(
      "configuration",
      "Paystack test mode is not configured.",
    );
  let res: globalThis.Response;
  try {
    res = await fetch(`${API}${path}`, {
      method: init?.method || "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
      ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
      signal: AbortSignal.timeout(12_000),
      redirect: "error",
    });
  } catch {
    throw new PaystackSandboxError(
      "upstream",
      "Paystack test API is currently unreachable.",
    );
  }
  let body: any;
  try {
    body = await res.json();
  } catch {
    throw new PaystackSandboxError(
      "upstream",
      "Paystack returned an unreadable response.",
    );
  }
  if (!res.ok || body?.status !== true || !body?.data) {
    throw new PaystackSandboxError(
      "upstream",
      `Paystack test operation was rejected (${res.status}).`,
    );
  }
  return body.data as T;
}

type InitializeData = {
  authorization_url: string;
  reference: string;
  access_code: string;
};
export async function initializePaystackSandbox(opts: {
  reference: string;
  email: string;
  amountKobo: number;
}) {
  const callback =
    process.env.PAYSTACK_SANDBOX_CALLBACK_URL ||
    (process.env.NODE_ENV === "production"
      ? "https://campusmart-sigma.vercel.app/wallet?paystack_test=returned"
      : "http://localhost:3000/wallet?paystack_test=returned");
  const callbackUrl = new URL(callback);
  const allowed = [
    "https://campusmart-sigma.vercel.app",
    "https://campus-mart.com.ng",
    "https://www.campus-mart.com.ng",
  ];
  if (process.env.NODE_ENV !== "production")
    allowed.push("http://localhost:3000", "http://127.0.0.1:3000");
  if (
    !allowed.includes(callbackUrl.origin) ||
    callbackUrl.username ||
    callbackUrl.password ||
    callbackUrl.pathname !== "/wallet"
  ) {
    throw new PaystackSandboxError(
      "configuration",
      "Invalid wallet callback origin or path.",
    );
  }
  callbackUrl.search = "?paystack_test=returned";
  callbackUrl.hash = "";
  const data = await paystackRequest<InitializeData>(
    "/transaction/initialize",
    {
      method: "POST",
      body: {
        email: opts.email,
        amount: opts.amountKobo,
        currency: "NGN",
        reference: opts.reference,
        callback_url: callbackUrl.toString(),
        metadata: {
          campusmart_sandbox_test: true,
          feature: "nonspendable_payment_test",
        },
      },
    },
  );
  if (
    data.reference !== opts.reference ||
    !/^https:\/\/checkout\.paystack\.com\//.test(
      data.authorization_url || "",
    ) ||
    !/^[A-Za-z0-9_-]{8,128}$/.test(data.access_code || "")
  ) {
    throw new PaystackSandboxError(
      "upstream",
      "Paystack returned unexpected checkout details.",
    );
  }
  return {
    reference: data.reference,
    checkoutUrl: data.authorization_url,
    accessCode: data.access_code,
  };
}

export type VerifiedPayment = {
  reference: string;
  status: string;
  amount: number;
  currency: string;
  domain: string;
  customer?: { email?: string };
  metadata?: unknown;
};
export async function verifyPaystackSandbox(reference: string) {
  return paystackRequest<VerifiedPayment>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
}

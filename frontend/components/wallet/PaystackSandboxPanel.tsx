"use client";
import ShortRef from "@/components/common/ShortRef";

import { useEffect, useRef, useState, type FormEvent } from "react";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const REF_KEY = "campusmart-paystack-sandbox-ref";
const SCRIPT_URL = "https://js.paystack.co/v2/inline.js";
const ngn = (n: number) => `₦${n.toLocaleString("en-NG")}`;

// The controlled input stores digits only. The visual value is formatted with
// grouping separators, while the API still receives an integer number of naira.
function onlyAmountDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, 7).replace(/^0+(?=\d)/, "");
}
function formattedAmount(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

type ProviderStatus = {
  success: boolean;
  configured?: boolean;
  message?: string;
  reference?: string;
  accessCode?: string;
  status?: string;
  notice?: string;
  amountNaira?: number;
};
type PopupCallbacks = {
  onSuccess?: (data: { reference?: string }) => void;
  onCancel?: () => void;
  onError?: (error: { message?: string }) => void;
};
type PopupInstance = { resumeTransaction: (accessCode: string, callbacks?: PopupCallbacks) => unknown };
type PopupConstructor = new () => PopupInstance;
type PopupWindow = Window & { PaystackPop?: PopupConstructor };
type Step = "amount" | "opening" | "checkout" | "verifying" | "verified" | "pending" | "review";

let scriptPromise: Promise<PopupConstructor> | null = null;
export function loadPopup(): Promise<PopupConstructor> {
  const current = (window as PopupWindow).PaystackPop;
  if (current) return Promise.resolve(current);
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<PopupConstructor>((resolve, reject) => {
    let script = document.querySelector<HTMLScriptElement>('script[data-campusmart-paystack-popup="v2"]');
    if (!script) {
      script = document.createElement("script");
      script.src = SCRIPT_URL;
      script.async = true;
      script.dataset.campusmartPaystackPopup = "v2";
      document.head.appendChild(script);
    }
    const active = script;
    const remove = () => {
      active.removeEventListener("load", loaded);
      active.removeEventListener("error", failed);
    };
    const loaded = () => {
      remove();
      const ctor = (window as PopupWindow).PaystackPop;
      if (ctor) resolve(ctor);
      else { scriptPromise = null; reject(new Error("Paystack Popup could not start.")); }
    };
    const failed = () => {
      remove(); scriptPromise = null; active.remove();
      reject(new Error("Paystack's checkout script could not load. Check your connection and try again."));
    };
    active.addEventListener("load", loaded, { once: true });
    active.addEventListener("error", failed, { once: true });
    // Handles a script loaded by another component between our first check and listener setup.
    if ((window as PopupWindow).PaystackPop) loaded();
  });
  return scriptPromise;
}

export default function PaystackSandboxPanel({refresh}:{refresh:()=>void}) {
  const [configured, setConfigured] = useState(false);
  const [checkingConfig, setCheckingConfig] = useState(true);
  const [amount, setAmount] = useState("1000");
  const [verifiedAmount, setVerifiedAmount] = useState<number | null>(null);
  const [reference, setReference] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>("amount");
  const [message, setMessage] = useState("");
  const activeRef = useRef("");
  const busyRef = useRef(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(REF_KEY) || "";
      if (/^CM-PST-SBX-[a-f0-9-]{36}$/i.test(saved)) {
        setReference(saved);
        activeRef.current = saved;
      }
    } catch {}
    const token = localStorage.getItem("campusmart-token") || "";
    fetch(`${API}/api/wallet/paystack/sandbox/status`, {
      cache: "no-store", headers: { Authorization: `Bearer ${token}` },
    }).then(res => res.json()).then((data: ProviderStatus) => setConfigured(!!data.configured))
      .catch(() => setConfigured(false)).finally(() => setCheckingConfig(false));
  }, []);

  async function call(path: string, init?: RequestInit): Promise<ProviderStatus> {
    const token = localStorage.getItem("campusmart-token") || "";
    const res = await fetch(`${API}/api/wallet/paystack/sandbox${path}`, {
      ...init, cache: "no-store", headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    const data = await res.json() as ProviderStatus;
    if (!res.ok || !data.success) throw new Error(data.message || "Payment test could not be completed.");
    return data;
  }

  async function verify(ref = activeRef.current) {
    if (!ref || busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setStep("verifying"); setMessage("Checking Paystack and matching the payment to CampusMart's record…");
    try {
      const data = await call(`/funding/${encodeURIComponent(ref)}/verify`, { method: "POST" });
      const result = data.status || "unknown";
      if (result === "verified_paid") {
        setVerifiedAmount(Number.isSafeInteger(data.amountNaira) ? Number(data.amountNaira) : null);
        setStep("verified");refresh();
        setMessage("Paystack confirmed the test payment. Only your test balance has changed.");
      } else if (result === "review_required") {
        setStep("review");
        setMessage("Payment details did not pass verification. No wallet credit. Please contact support before retrying.");
      } else {
        setStep("pending");
        setMessage(data.notice || "Payment has not been confirmed. You can check again.");
      }
    } catch (error) {
      setStep("pending");
      setMessage(error instanceof Error ? error.message : "Verification could not finish. Use Check payment status to retry.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  function openCheckout(code: string, ref: string) {
    setStep("checkout");
    setMessage("Finish the payment in the secure Paystack popup. Your CampusMart page will stay open.");
    try {
      const Constructor = (window as PopupWindow).PaystackPop;
      if (!Constructor) throw new Error("Paystack Popup is not ready. Please try again.");
      const popup = new Constructor();
      popup.resumeTransaction(code, {
        onSuccess: result => {
          // The popup is a notification, never proof of payment.
          if (result.reference && result.reference !== ref) {
            setStep("review");
            setMessage("Paystack returned an unexpected reference. No wallet credit was made.");
            return;
          }
          void verify(ref);
        },
        onCancel: () => {
          setStep("pending");
          setMessage("Checkout closed. No payment has been confirmed. You can reopen it or check the status.");
        },
        onError: error => {
          setStep("pending");
          setMessage(error.message || "Paystack checkout could not open. You can retry safely.");
        },
      });
    } catch (error) {
      setStep("pending");
      setMessage(error instanceof Error ? error.message : "Could not open Paystack checkout.");
    }
  }

  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const n = Number(amount);
    if (!quote || quote.amountNaira!==n || !configured || !agreed || !Number.isSafeInteger(n) || n < 1000 || n > 50000 || busyRef.current) return;
    busyRef.current = true; setBusy(true); setMessage(""); setStep("opening");
    try {
      // First load the provider's official Popup V2; never send any secret to the browser.
      const [_, data] = await Promise.all([
        loadPopup(),
        call("/funding", { method: "POST", body: JSON.stringify({ amountNaira: n, totalKobo: quote?.totalKobo }) }),
      ]);
      if (!data.reference || !/^CM-PST-SBX-[a-f0-9-]{36}$/i.test(data.reference) ||
          !data.accessCode || !/^[A-Za-z0-9_-]{8,128}$/.test(data.accessCode)) {
        throw new Error("Paystack did not return a valid inline-checkout code.");
      }
      activeRef.current = data.reference;
      setReference(data.reference);
      setAccessCode(data.accessCode);
      setVerifiedAmount(null);
      try { sessionStorage.setItem(REF_KEY, data.reference); } catch {}
      openCheckout(data.accessCode, data.reference);
    } catch (error) {
      setStep("amount");
      setMessage(error instanceof Error ? error.message : "Could not create a test payment.");
    } finally { busyRef.current = false; setBusy(false); }
  }

  const number = Number(amount);
  const [quote,setQuote]=useState<{amountNaira:number;totalKobo:number}>();
  useEffect(()=>{
    setQuote(undefined);setAgreed(false);
    if(!configured||number<1000||number>50000)return;
    let active=true;
    const timer=setTimeout(()=>{call("/quote?amount="+number).then((q:any)=>{if(active)setQuote(q)}).catch(()=>{if(active)setMessage("Fee estimate unavailable. Retry shortly.")})},250);
    return ()=>{active=false;clearTimeout(timer)};
  },[number,configured]);
  const canStart = quote?.amountNaira===number && configured && agreed && !busy && Number.isSafeInteger(number) && number >= 1000 && number <= 50000;
  return <section className="cmw-paystack-inline" aria-label="Paystack popup checkout test">
    <div className="cmw-paystack-status"><strong>Paystack</strong><span>TEST MODE</span></div>
    {step === "verified" ? <div className="cmw-payment-receipt" role="status">
      <div className="cmw-receipt-check" aria-hidden="true">✓</div>
      <h3>Test payment verified</h3>
      <p>Your test balance includes this deposit. You can use it at sandbox checkout.</p>
      <div className="cmw-receipt-detail"><span>Test amount</span><strong>{verifiedAmount === null ? "Verified" : ngn(verifiedAmount)}</strong></div>
      <div className="cmw-receipt-detail"><span>Payment status</span><strong>Verified · Test</strong></div>
      <div className="cmw-receipt-detail"><span>Reference</span><code><ShortRef value={reference}/></code></div>
      <button type="button" className="cmw-light-button" onClick={() => { setStep("amount"); setReference(""); setAccessCode(""); activeRef.current = ""; try { sessionStorage.removeItem(REF_KEY); } catch {} }}>Make another test payment</button>
    </div> : <>
      <form className="cmw-inline-form" onSubmit={start}>
        <label htmlFor="cmw-paystack-amount">Amount (NGN)</label>
        <div className="cmw-inline-amount"><span aria-hidden="true">₦</span><input id="cmw-paystack-amount" type="text" inputMode="numeric" autoComplete="off" pattern="[0-9,]*" aria-describedby="cmw-paystack-amount-hint" value={formattedAmount(amount)} onChange={event => setAmount(onlyAmountDigits(event.target.value))} disabled={busy || step === "checkout" || step === "verifying"}/></div>
        <p id="cmw-paystack-amount-hint" className="cmw-inline-amount-hint">Choose between ₦1,000 and ₦50,000. This is a simulated payment, not a live wallet deposit.</p>
        {quote?.amountNaira===number&&<p>Paystack test processing fee ₦{((quote.totalKobo-number*100)/100).toFixed(2)} · Pay ₦{(quote.totalKobo/100).toLocaleString("en-NG",{minimumFractionDigits:2})} · Test credit {ngn(number)}</p>}
        <label className="cmw-inline-consent"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} disabled={busy||quote?.amountNaira!==number}/><span>I confirm the total. Only my test balance will increase.</span></label>
        <button type="submit" className="cmw-primary cmw-inline-pay" disabled={!canStart || step === "verifying" || step === "checkout"}>{step === "opening" ? "Opening secure checkout…" : "Continue with Paystack"}</button>
      </form>
      {reference && step !== "verifying" && step !== "checkout" && <div className="cmw-inline-review">
        <p>Previous test reference: <code><ShortRef value={reference}/></code></p>
        <div className="cmw-inline-review-buttons">
          {accessCode && <button type="button" className="cmw-light-button" onClick={() => openCheckout(accessCode, reference)}>Reopen checkout</button>}
          <button type="button" className="cmw-light-button" disabled={busy} onClick={() => void verify(reference)}>Check payment status</button>
        </div>
      </div>}
      {step === "verifying" && <div className="cmw-payment-verifying" role="status" aria-live="polite"><span className="cmw-inline-spinner" aria-hidden="true"/><strong>Verifying payment…</strong><p>We are confirming the reference and amount with Paystack. Please don't retry this payment yet.</p></div>}
      {checkingConfig ? <p className="cmw-note">Connecting to the sandbox…</p> : !configured ? <p className="cmw-error" role="alert">Paystack test mode is not configured on the backend. Check PAYSTACK_SANDBOX_ENABLED and your test secret.</p> : null}
      {message && <p role="status" className="cmw-inline-message">{message}</p>}
    </>}
    <p className="cmw-inline-footnote">Secure checkout by Paystack · Test transaction only · No real money moves</p>
  </section>;
}

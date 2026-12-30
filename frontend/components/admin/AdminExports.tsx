"use client";
import { useState } from "react";
export async function financeAPI(path: string, body?: object) {
  const res = await fetch(
    (process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000") +
      "/api/admin/operations/finance/" +
      path,
    {
      cache: "no-store",
      headers: {
        Authorization:
          "Bearer " + sessionStorage.getItem("campusmart-admin-token"),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
    },
  );
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success)
    throw Error(
      data?.message || "Finance API unavailable. Check the backend release.",
    );
  return data;
}
const stamp = (s: string) =>
  new Date(s).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const fmt = (n: number) =>
  n.toLocaleString("en-NG", { maximumFractionDigits: 2 });
const pretty = (s: string) => s.replace(/_/g, " ").toUpperCase();
async function brand() {
  const logo = new Image();
  logo.src = "/campusmart-logo.webp";
  await logo.decode();
  return logo;
}
type Receipt = {
  id: string;
  sandbox?: boolean;
  live?: boolean;
  buyer: { name: string };
  createdAt: string;
  status: string;
  paymentStatus: string;
  items: {
    productTitle: string;
    vendorId: string;
    lineTotal: number;
    quantity: number;
    status: string;
  }[];
  subtotal: number;
  fee: number;
  total: number;
  vendorFulfillments: { vendorId: string; verifiedAt: string | null }[];
};
async function receipt(o: Receipt, names: Record<string, string>) {
  const logo = await brand();
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d")!;
  const paid = o.paymentStatus === "paid" && (o.sandbox || o.live);
  const lines: { title: string; value: string; small: boolean }[] = [];
  function row(title: string, value = "", small = false) {
    g.font = (small ? "22" : "bold 27") + "px Arial";
    let line = "";
    for (const c of title) {
      if (g.measureText(line + c).width > (value ? 590 : 830)) {
        lines.push({ title: line, value: "", small });
        line = "";
      }
      line += c;
    }
    lines.push({ title: line, value, small });
  }
  row("Buyer · " + o.buyer.name);
  row("Order " + o.id, "", true);
  row(stamp(o.createdAt) + " WAT · " + pretty(o.status), "", true);
  for (const i of o.items) {
    row(i.quantity + " × " + i.productTitle, "₦" + fmt(i.lineTotal));
    const at = o.vendorFulfillments.find(
      (f) => f.vendorId === i.vendorId,
    )?.verifiedAt;
    row(
      (names[i.vendorId] || "Seller") +
        " · " +
        (at ? "Handoff " + stamp(at) + " WAT" : pretty(i.status)),
      "",
      true,
    );
  }
  row("Items", "₦" + fmt(o.subtotal));
  row("Buyer service fee", "₦" + fmt(o.fee));
  canvas.width = 960;
  canvas.height = 472 + lines.length * 49;
  if (canvas.height > 16000) throw Error("Order too long for a single image.");
  g.fillStyle = "#fffaf6";
  g.fillRect(0, 0, 960, canvas.height);
  g.fillStyle = "#50132c";
  g.fillRect(0, 0, 960, 215);
  g.drawImage(logo, 55, 36, 62, 62);
  g.fillStyle = "white";
  g.font = "bold 40px Arial";
  g.fillText("CampusMart", 131, 82);
  g.fillStyle = "#ffce41";
  g.font = "bold 29px Arial";
  g.fillText(
    (o.sandbox ? "TEST · " : o.live ? "" : "LEGACY · ") +
      (paid ? "ORDER RECEIPT" : "ORDER SUMMARY") +
      "   /   " +
      pretty(o.paymentStatus),
    56,
    162,
    844,
  );
  let y = 268;
  for (const l of lines) {
    g.fillStyle = l.small ? "#695360" : "#281721";
    g.font = l.small ? "22px Arial" : "bold 27px Arial";
    g.fillText(l.title, 56, y);
    g.textAlign = "right";
    g.fillText(l.value, 904, y, 232);
    g.textAlign = "left";
    y += 49;
  }
  g.fillStyle = "#53172e";
  g.fillRect(40, y, 880, 88);
  g.fillStyle = "white";
  g.font = "bold 31px Arial";
  g.fillText("Order total", 64, y + 54);
  g.textAlign = "right";
  g.fillText("₦" + fmt(o.total), 896, y + 54);
  g.fillStyle = "#53172e";
  g.font = "23px Arial";
  g.fillText(
    o.sandbox
      ? "Sandbox · No real payment"
      : paid
        ? "CampusMart"
        : "Order record only · No proof of payment",
    900,
    y + 152,
  );
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((v) =>
      v ? resolve(v) : reject(Error("Image export failed")),
    ),
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "CampusMart-" + (paid ? "receipt-" : "order-") + o.id + ".png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
type EventRow = {
  date: string;
  kind: string;
  ref: string;
  detail: string;
  amount: number;
};
async function statement(id: string) {
  const [{ jsPDF }, logo, d] = await Promise.all([
    import("jspdf"),
    brand(),
    financeAPI("statement/" + encodeURIComponent(id)),
  ]);
  const pdf = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const pic = document.createElement("canvas");
  pic.width = pic.height = 96;
  pic.getContext("2d")!.drawImage(logo, 0, 0, 96, 96);
  const events: EventRow[] = d.events;
  let y = 0;
  function page() {
    pdf.setFillColor("#50132c").rect(0, 0, 596, 80, "F");
    pdf.addImage(pic, "PNG", 32, 21, 39, 39);
    pdf
      .setTextColor("#ffffff")
      .setFont("helvetica", "bold")
      .setFontSize(20)
      .text("CampusMart", 82, 47);
    pdf
      .setFontSize(11)
      .setTextColor("#ffcf43")
      .text(pretty(d.environment) + "   /   ACCOUNT STATEMENT", 560, 45, {
        align: "right",
      });
    pdf
      .setTextColor("#321a27")
      .setFontSize(14)
      .text(d.person.name, 36, 109, { maxWidth: 520 });
    y = 121 + pdf.getTextDimensions(d.person.name, { maxWidth: 520 }).h;
    pdf
      .setFontSize(10)
      .setFont("helvetica", "normal")
      .text(
        "Joined " +
          stamp(d.person.createdAt) +
          "   /   " +
          pretty(d.person.role) +
          "   /   Account ending " +
          id.slice(-8),
        36,
        y,
      );
    pdf.text(
      "Through " + stamp(d.asOf) + " WAT   /   Wallet activity in NGN",
      36,
      y + 16,
    );
    y += 45;
    pdf
      .setTextColor("#601e39")
      .setFont("helvetica", "bold")
      .text("Date (WAT)", 36, y)
      .text("Activity and reference", 158, y)
      .text("Change", 559, y, { align: "right" });
    y += 19;
  }
  page();
  let earned = 0,
    spent = 0;
  for (const e of events) {
    if (e.kind === "seller_settlement") earned += e.amount;
    if (e.kind === "checkout_debit") spent -= e.amount;
    if (y > 736) {
      pdf.addPage();
      page();
    }
    pdf
      .setTextColor("#321a27")
      .setFont("helvetica", "bold")
      .setFontSize(10)
      .text(pretty(e.kind), 158, y)
      .text(fmt(e.amount), 559, y, { align: "right" });
    pdf
      .setFont("helvetica", "normal")
      .setFontSize(9)
      .text(stamp(e.date), 36, y);
    y += 13;
    pdf.setTextColor("#695360");
    for (const line of pdf.splitTextToSize(
      e.ref + (e.detail ? "   /   " + e.detail : ""),
      393,
    )) {
      if (y > 770) {
        pdf.addPage();
        page();
        pdf.setFont("helvetica", "normal").setFontSize(9);
      }
      pdf.text(line, 158, y);
      y += 12;
    }
    pdf.setDrawColor("#ebdfe2").line(36, y, 559, y);
    y += 17;
  }
  if (y > 733) {
    pdf.addPage();
    page();
  }
  pdf
    .setTextColor("#50132c")
    .setFont("helvetica", "bold")
    .setFontSize(11)
    .text(
      "Checkout debits   " +
        fmt(spent) +
        "     /     Seller credits   " +
        fmt(earned),
      36,
      y + 8,
    );
  pdf
    .setFontSize(9)
    .setFont("helvetica", "normal")
    .text(
      events.length
        ? "Totals exclude refunds and other adjustments, which appear separately above."
        : "No wallet activity in this environment.",
      36,
      y + 26,
    );
  const count = pdf.getNumberOfPages();
  for (let i = 1; i <= count; i++) {
    pdf.setPage(i);
    pdf
      .setFontSize(9)
      .text("Private account record   /   CampusMart", 36, 812)
      .text(i + " / " + count, 559, 812, { align: "right" });
  }
  pdf.save("CampusMart-statement-" + id.slice(-8) + ".pdf");
}
function Download({
  label,
  action,
}: {
  label: string;
  action: () => Promise<void>;
}) {
  const [busy, set] = useState(false),
    [err, error] = useState("");
  return (
    <span>
      <button
        className="cm3-btn"
        type="button"
        disabled={busy}
        onClick={async () => {
          set(true);
          error("");
          try {
            await action();
          } catch (e) {
            error((e as Error).message);
          } finally {
            set(false);
          }
        }}
      >
        {busy ? "Preparing…" : label}
      </button>
      {err && <span role="alert">{err}</span>}
    </span>
  );
}
export function Statement({ id }: { id: string }) {
  return (
    <Download label="Download statement PDF" action={() => statement(id)} />
  );
}
export function ReceiptButton({
  order,
  names,
}: {
  order: Receipt;
  names: Record<string, string>;
}) {
  return (
    <Download
      label={
        order.paymentStatus === "paid" && (order.sandbox || order.live)
          ? "Download receipt PNG"
          : "Download order summary PNG"
      }
      action={() => receipt(order, names)}
    />
  );
}

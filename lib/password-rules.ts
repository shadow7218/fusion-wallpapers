import crypto from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Sends Fusion's sign-up / reset codes through Resend (a fast email API) instead of Neon's
 * default shared sender. It does nothing until you add this URL as a webhook in Neon Auth
 * (subscribe to "send.otp") and set RESEND_API_KEY + EMAIL_FROM in Vercel.
 */

async function verifyWebhook(rawBody: string, headers: Headers) {
  const signature = headers.get("neon-better-auth-signature");
  const kid = headers.get("neon-better-auth-signature-kid");
  const timestamp = headers.get("neon-better-auth-timestamp");
  if (!signature || !kid || !timestamp) throw new Error("Missing required Neon webhook headers");

  const res = await fetch(`${process.env.NEON_AUTH_BASE_URL}/.well-known/jwks.json`);
  const jwks = await res.json();
  const jwk = jwks.keys.find((k: { kid: string }) => k.kid === kid);
  if (!jwk) throw new Error(`Key ${kid} not found in JWKS`);

  const publicKey = crypto.createPublicKey({ key: jwk, format: "jwk" });
  const [headerB64, emptyPayload, signatureB64] = signature.split(".");
  if (emptyPayload !== "") throw new Error("Expected detached JWS format");

  const payloadB64 = Buffer.from(rawBody, "utf8").toString("base64url");
  const signaturePayload = `${timestamp}.${payloadB64}`;
  const signaturePayloadB64 = Buffer.from(signaturePayload, "utf8").toString("base64url");
  const signingInput = `${headerB64}.${signaturePayloadB64}`;

  const ok = crypto.verify(null, Buffer.from(signingInput), publicKey, Buffer.from(signatureB64, "base64url"));
  if (!ok) throw new Error("Invalid webhook signature");

  const ageMs = Date.now() - parseInt(timestamp, 10);
  if (ageMs > 5 * 60 * 1000) throw new Error("Webhook timestamp too old");

  return JSON.parse(rawBody);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function buildEmail(type: string, code: string, minutes: number) {
  const subject =
    type === "forget-password"
      ? "Reset your Fusion password"
      : type === "email-verification"
        ? "Verify your email for Fusion"
        : "Your Fusion sign-in code";
  const intro =
    type === "forget-password"
      ? "Use this code to choose a new password."
      : type === "email-verification"
        ? "Use this code to finish creating your account."
        : "Use this code to sign in.";
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;background:#05060a;padding:28px 16px">
  <div style="max-width:420px;margin:0 auto;background:#0f1117;border:1px solid #23262f;border-radius:20px;padding:28px;color:#f4f5f8">
    <div style="font-size:20px;font-weight:800;letter-spacing:.14em">FUSION</div>
    <p style="margin:18px 0 6px;font-size:15px;color:#c9ccd6">${esc(intro)}</p>
    <div style="font-size:34px;font-weight:800;letter-spacing:.35em;margin:14px 0;color:#ffffff">${esc(code)}</div>
    <p style="margin:0;font-size:12px;color:#8b8f9c">This code expires in ${minutes} minute${minutes === 1 ? "" : "s"}. If you didn't ask for it, you can ignore this email.</p>
  </div></div>`;
  return { subject, html };
}

async function sendViaResend(to: string, subject: string, html: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY is not set");
  // EMAIL_FROM must be an address on a domain you verified in Resend, e.g. "Fusion <auth@yourdomain.com>"
  const from = process.env.EMAIL_FROM || "Fusion <onboarding@resend.dev>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  let payload: any;
  try {
    payload = await verifyWebhook(rawBody, request.headers);
  } catch {
    return NextResponse.json({ error: "Invalid webhook" }, { status: 401 });
  }

  if (payload.event_type !== "send.otp") {
    return NextResponse.json({ success: true, ignored: payload.event_type });
  }

  const email: string | undefined = payload.user?.email;
  const code: string | undefined = payload.event_data?.otp_code;
  if (!email || !code) return NextResponse.json({ error: "Bad payload" }, { status: 400 });

  const minutes = Math.max(
    1,
    Math.round((new Date(payload.event_data?.expires_at || Date.now() + 5 * 60000).getTime() - Date.now()) / 60000)
  );
  const { subject, html } = buildEmail(String(payload.event_data?.otp_type || ""), code, minutes);

  // Answer Neon straight away; the email is sent in the background so nothing waits on it.
  after(async () => {
    try {
      await sendViaResend(email, subject, html);
    } catch (err) {
      console.error("Could not send OTP email:", err);
    }
  });

  return NextResponse.json({ success: true });
}

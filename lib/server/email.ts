import "server-only";
import { Resend } from "resend";
import { env } from "./env";

// Emails in Lantern's voice (spec 01: rewritten auth templates). Sent through Resend.

let client: Resend | null = null;
function resend() {
  if (!env.resendApiKey) return null;
  client ??= new Resend(env.resendApiKey);
  return client;
}

function layout(title: string, body: string, cta: { label: string; url: string }, footnote: string) {
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!doctype html><html><body style="margin:0;background:#FAFAF7;font-family:Inter,Segoe UI,Arial,sans-serif;color:#1C1E26">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:40px 16px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border:1px solid #E6E4DE;border-radius:14px;padding:32px">
    <tr><td style="font-size:18px;font-weight:700;letter-spacing:-0.02em;padding-bottom:24px">
      <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#F2A93B;margin-right:8px"></span>Lantern
    </td></tr>
    <tr><td style="font-size:22px;line-height:30px;font-weight:600;padding-bottom:12px">${esc(title)}</td></tr>
    <tr><td style="font-size:15px;line-height:24px;color:#5B5F6B;padding-bottom:24px">${esc(body)}</td></tr>
    <tr><td style="padding-bottom:24px">
      <a href="${esc(cta.url)}" style="display:inline-block;background:#C94D0B;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px">${esc(cta.label)}</a>
    </td></tr>
    <tr><td style="font-size:13px;line-height:20px;color:#5B5F6B">${esc(footnote)}<br><br>
      If the button doesn't work, paste this link into your browser:<br>
      <a href="${esc(cta.url)}" style="color:#5B5F6B;word-break:break-all">${esc(cta.url)}</a>
    </td></tr>
  </table></td></tr></table></body></html>`;
}

async function send(to: string, subject: string, html: string, text: string) {
  const r = resend();
  if (!r) {
    // No RESEND_API_KEY: print instead so local development still works.
    console.warn(`[email] RESEND_API_KEY is not set. Email to ${to}:\n  ${subject}\n  ${text}`);
    return;
  }
  const { error } = await r.emails.send({ from: env.emailFrom, to, subject, html, text });
  if (error) throw new Error(`Resend: ${error.message}`);
}

export async function sendVerificationEmail(to: string, name: string, token: string) {
  const url = `${env.appUrl}/api/auth/verify?token=${encodeURIComponent(token)}`;
  const first = name.split(" ")[0] || "there";
  await send(
    to,
    "Confirm your email for Lantern",
    layout(
      `Hi ${first}, one quick step`,
      "Confirm this is your email and we'll get your first lesson ready. Lumi is already warming up.",
      { label: "Confirm my email", url },
      "This link works for 24 hours. If you didn't create a Lantern account, you can ignore this email.",
    ),
    `Confirm your email for Lantern: ${url}\n\nThis link works for 24 hours.`,
  );
}

export async function sendPasswordResetEmail(to: string, token: string) {
  const url = `${env.appUrl}/reset/confirm?token=${encodeURIComponent(token)}`;
  await send(
    to,
    "Reset your Lantern password",
    layout(
      "Let's get you back in",
      "Someone (hopefully you) asked to reset the password for this Lantern account. Pick a new one below.",
      { label: "Choose a new password", url },
      "This link works for 1 hour and only once. If you didn't ask for this, you can ignore this email; your password stays the same.",
    ),
    `Reset your Lantern password: ${url}\n\nThis link works for 1 hour.`,
  );
}

/** Spec 12: a reminder (deadline, briefing, prepared material) for users who turned email on. */
export async function sendReminderEmail(to: string, title: string, body: string | null, href: string | null) {
  const url = `${env.appUrl}${href ?? "/feed"}`;
  await send(
    to,
    title,
    layout(
      title,
      body ?? "Your Learning Feed has something for you.",
      { label: "Open Lantern", url },
      "You get these because email reminders are on in Settings › Notifications.",
    ),
    `${title}\n\n${body ?? ""}\n\n${url}`,
  );
}

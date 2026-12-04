import nodemailer from "nodemailer";
import type { TriggeredAlert } from "./repository.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type SendEmail = (message: EmailMessage) => Promise<void>;

/**
 * Sends mail through any SMTP server, e.g. Gmail with an app password:
 * smtps://you%40gmail.com:app-password@smtp.gmail.com:465
 */
/** Fail fast instead of hanging for minutes when a host blocks SMTP. nodemailer
 * reads these options from the URL's query string. */
function withTimeouts(smtpUrl: string) {
  const url = new URL(smtpUrl);
  const timeouts: [string, string][] = [["connectionTimeout", "10000"], ["greetingTimeout", "10000"], ["socketTimeout", "20000"]];
  for (const [name, ms] of timeouts) {
    if (!url.searchParams.has(name)) url.searchParams.set(name, ms);
  }
  return url.toString();
}

export function smtpSender(smtpUrl: string, from?: string): SendEmail {
  const transport = nodemailer.createTransport(withTimeouts(smtpUrl));
  if (!from) {
    const login = decodeURIComponent(new URL(smtpUrl).username);
    from = `Kisan Sakha <${login}>`;
  }
  return async (message) => {
    await transport.sendMail({ from, ...message });
  };
}

/**
 * Sends mail by POSTing it to the api/send-email Vercel function, which does
 * the SMTP part. For hosts that block SMTP, like Render's free plan.
 */
export function relaySender(
  relayUrl: string,
  token: string,
  fetchImpl: typeof fetch = fetch,
): SendEmail {
  return async (message) => {
    const response = await fetchImpl(relayUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-proxy-token": token },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`mail relay answered ${response.status}: ${detail.slice(0, 200)}`);
    }
  };
}

const rupees =(value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

const formatDate = (isoDate: string) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${isoDate}T00:00:00Z`));

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function alertEmail(alert: TriggeredAlert, siteUrl: string): EmailMessage {
  const where = alert.district ? `${alert.district}, ${alert.state}` : alert.state;
  const condition = alert.direction === "above" ? "above" : "below";
  const subject = `${alert.commodity} is ${rupees(alert.modalPrice)}/qtl at ${alert.market}: ${condition} your ${rupees(alert.targetPrice)} alert`;
  const pricesUrl = `${siteUrl.replace(/\/$/, "")}/mandi-prices`;

  const lines = [
    `${alert.commodity} sold at a modal price of ${rupees(alert.modalPrice)} per quintal at ${alert.market} (${alert.marketDistrict}) on ${formatDate(alert.priceDate)}.`,
    `That is ${condition} your alert of ${rupees(alert.targetPrice)} for ${where}.`,
    "",
    `See today's prices: ${pricesUrl}`,
    `Turn this alert off or delete it on the same page. You get at most one email per price date for each alert.`,
    "",
    "Prices come from Agmarknet (Government of India) and can change before you reach the mandi.",
    "— Kisan Sakha",
  ];

  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2d24;max-width:520px">
  <p><strong>${escapeHtml(alert.commodity)}</strong> sold at a modal price of
  <strong>${rupees(alert.modalPrice)}</strong> per quintal at
  <strong>${escapeHtml(alert.market)}</strong> (${escapeHtml(alert.marketDistrict)}) on ${formatDate(alert.priceDate)}.</p>
  <p>That is ${condition} your alert of ${rupees(alert.targetPrice)} for ${escapeHtml(where)}.</p>
  <p><a href="${pricesUrl}" style="background:#2d6a3e;color:#fff;padding:10px 16px;border-radius:6px;text-decoration:none">See today's prices</a></p>
  <p style="font-size:13px;color:#5b6b60">Turn this alert off or delete it on the Mandi Prices page. You get at most one email per price date for each alert.
  Prices come from Agmarknet (Government of India) and can change before you reach the mandi.</p>
</div>`;

  return { to: alert.email, subject, text: lines.join("\n"), html };
}

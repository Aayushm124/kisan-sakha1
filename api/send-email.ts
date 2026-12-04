/**
 * Vercel Function: sends one email over SMTP for the API.
 *
 * Render's free plan blocks outbound SMTP (ports 25, 465 and 587), so the API
 * on Render can't reach Gmail itself. It POSTs the message here over HTTPS
 * instead, and this function hands it to the SMTP server in SMTP_URL.
 *
 * Only callers holding the proxy token can use it, the sender address is fixed
 * by the server's env, and each call carries exactly one recipient.
 */
import nodemailer from "nodemailer";

/** Constant-time check of the x-proxy-token header. Kept in this file on purpose:
 * Vercel runs these functions as ES modules, where an extensionless relative
 * import fails at runtime. */
function hasValidProxyToken(request: Request, expected: string | undefined) {
  const given = request.headers.get("x-proxy-token") ?? "";
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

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

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

interface Message {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function parseMessage(body: unknown): Message | null {
  if (!body || typeof body !== "object") return null;
  const { to, subject, text, html } = body as Record<string, unknown>;
  if (typeof to !== "string" || to.length > 254 || !EMAIL.test(to)) return null;
  if (typeof subject !== "string" || subject.length === 0 || subject.length > 200 || /[\r\n]/.test(subject)) return null;
  if (typeof text !== "string" || text.length > 20_000) return null;
  if (typeof html !== "string" || html.length > 50_000) return null;
  return { to, subject, text, html };
}

export async function POST(request: Request) {
  const token = process.env.MAIL_RELAY_TOKEN ?? process.env.GEMINI_PROXY_TOKEN ?? process.env.AGMARKNET_PROXY_TOKEN;
  if (!hasValidProxyToken(request, token)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const smtpUrl = process.env.SMTP_URL;
  if (!smtpUrl) {
    return Response.json({ error: "SMTP_URL is not set on Vercel." }, { status: 503 });
  }

  const message = parseMessage(await request.json().catch(() => null));
  if (!message) {
    return Response.json({ error: "Invalid message." }, { status: 400 });
  }

  const from = process.env.MAIL_FROM ?? `Kisan Sakha <${decodeURIComponent(new URL(smtpUrl).username)}>`;
  const transport = nodemailer.createTransport(withTimeouts(smtpUrl));

  try {
    await transport.sendMail({ from, ...message });
    return Response.json({ sent: true });
  } catch (error) {
    // Never echo the SMTP URL (it holds the password); nodemailer errors don't include it.
    console.error("send-email failed:", (error as Error).message);
    return Response.json({ error: "The mail server refused the message." }, { status: 502 });
  }
}

import type { AlertRepository } from "./repository.js";
import { alertEmail, type SendEmail } from "./email.js";

export interface CheckAlertsOptions {
  repo: AlertRepository;
  /** Null when SMTP is not configured: matches are logged but not marked as sent. */
  send: SendEmail | null;
  siteUrl: string;
  /** Ignore price dates older than this, so stale data never triggers an email. */
  maxAgeDays?: number;
  log?: (message: string) => void;
}

/** Emails every alert whose condition today's prices meet. One failed email does not stop the rest. */
export async function checkAlerts({ repo, send, siteUrl, maxAgeDays = 3, log = console.log }: CheckAlertsOptions) {
  const triggered = await repo.findTriggered(maxAgeDays);
  let sent = 0;
  let failed = 0;

  if (!send) {
    if (triggered.length) log(`${triggered.length} price alerts matched, but SMTP_URL is not set; no emails sent`);
    return { matched: triggered.length, sent, failed };
  }

  for (const alert of triggered) {
    try {
      await send(alertEmail(alert, siteUrl));
      await repo.markNotified(alert.id, alert.priceDate);
      sent++;
    } catch (error) {
      failed++;
      log(`price alert ${alert.id} email failed: ${(error as Error).message}`);
    }
  }
  log(`price alerts: ${triggered.length} matched, ${sent} emailed, ${failed} failed`);
  return { matched: triggered.length, sent, failed };
}

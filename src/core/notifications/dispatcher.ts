import crypto from "node:crypto";

export interface RegressionAlertPayload {
  domain: string;
  eventType: "noindex_detected" | "llms_txt_removed" | "ai_crawlers_blocked" | "score_drop";
  summary: string;
  previousScore?: number;
  currentScore?: number;
  detectedAt: string;
}

export function formatSlackPayload(alert: RegressionAlertPayload) {
  return {
    text: `*[SEO-Studio Alert]* ${alert.domain} — ${alert.eventType}`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${alert.domain}* (${alert.eventType})\n${alert.summary}`,
        },
      },
    ],
  };
}

export function signWebhookPayload(payloadJson: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadJson).digest("hex");
}

export async function dispatchRegressionAlert(
  alert: RegressionAlertPayload,
  opts?: { webhookUrl?: string; webhookSecret?: string; emailTo?: string }
): Promise<{ delivered: boolean; channels: string[] }> {
  const channels: string[] = [];

  if (opts?.webhookUrl) {
    try {
      const body = JSON.stringify(formatSlackPayload(alert));
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (opts.webhookSecret) {
        headers["x-seo-studio-signature"] = signWebhookPayload(body, opts.webhookSecret);
      }
      const res = await fetch(opts.webhookUrl, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) channels.push("webhook");
    } catch {
      // non-fatal
    }
  }

  if (opts?.emailTo && process.env.RESEND_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "SEO-Studio Alerts <alerts@seo-studio.local>",
          to: [opts.emailTo],
          subject: `[SEO-Studio] ${alert.domain}: ${alert.eventType}`,
          html: `<p><strong>${alert.domain}</strong></p><p>${alert.summary}</p><p>Detected: ${alert.detectedAt}</p>`,
        }),
        signal: AbortSignal.timeout(4000),
      });
      if (res.ok) channels.push("resend");
    } catch {
      // non-fatal
    }
  }

  return { delivered: channels.length > 0, channels };
}

import "server-only";
import nodemailer from "nodemailer";
import { sendMail } from "@/lib/mail";
import { getDictionary } from "./i18n/dictionary";
import { getSwDatabase } from "./db/client";
import { SW_COLLECTIONS } from "./db/collection-names";
import type { Withdrawal } from "./db/withdrawals";

export function withdrawalMailEnabled() {
  return Boolean(
    process.env.RESEND_API_KEY ||
      (process.env.WITHDRAWAL_SMTP_URL && process.env.WITHDRAWAL_MAIL_FROM),
  );
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Claim each message before network I/O; after a crash the lease expires.
export async function sendWithdrawalReceipts() {
  if (!withdrawalMailEnabled()) return;
  const rows = (await getSwDatabase()).collection<Withdrawal>(SW_COLLECTIONS.withdrawals);
  const subjectPrefix = `${getDictionary().withdrawal.receipt} – BuchArena Schreibwerkstatt`;

  for (let i = 0; i < 10; i++) {
    const row = await rows.findOneAndUpdate(
      { nextMailAt: { $lte: new Date() } },
      { $set: { nextMailAt: new Date(Date.now() + 10 * 60_000) } },
      { sort: { nextMailAt: 1 }, returnDocument: "after" },
    );
    if (!row) return;
    try {
      if (process.env.WITHDRAWAL_SMTP_URL && process.env.WITHDRAWAL_MAIL_FROM) {
        const transport = nodemailer.createTransport(process.env.WITHDRAWAL_SMTP_URL, {
          disableFileAccess: true,
          disableUrlAccess: true,
        });
        await transport.sendMail({
          from: process.env.WITHDRAWAL_MAIL_FROM,
          to: { name: "", address: row.email },
          subject: subjectPrefix,
          text: row.receipt,
          messageId: `<withdrawal-${row._id}@bucharena.org>`,
        });
      } else {
        await sendMail(
          row.email,
          subjectPrefix,
          `<pre style="font-family:system-ui,sans-serif;white-space:pre-wrap;">${escapeHtml(row.receipt)}</pre>`,
        );
      }
    } catch {
      console.error("Withdrawal confirmation delivery pending", row._id);
      continue;
    }
    await rows.updateOne(
      { _id: row._id },
      { $set: { sentAt: new Date() }, $unset: { nextMailAt: "" } },
    );
  }
}

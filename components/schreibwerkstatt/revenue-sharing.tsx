"use client";

import { AFFILIATE_RATE_BPS, AFFILIATE_AUTHOR_RATE_BPS, AFFILIATE_PLATFORM_RATE_BPS, STANDARD_AUTHOR_RATE_BPS, STANDARD_PLATFORM_RATE_BPS } from "@/lib/schreibwerkstatt/domain/affiliates";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";

export function RevenueSharing() {
  const locale = ("de" as const);
  const t = getDictionary(locale).feedbackUi.authorOverview;
  return <div className="revenue-sharing"><p><strong>{t.revenueWithoutAffiliate}</strong> {t.revenueWithoutAffiliateText.replace("{author}", String(STANDARD_AUTHOR_RATE_BPS / 100)).replace("{platform}", String(STANDARD_PLATFORM_RATE_BPS / 100))}</p><p><strong>{t.revenueWithAffiliate}</strong> {t.revenueWithAffiliateText.replace("{affiliate}", String(AFFILIATE_RATE_BPS / 100)).replace("{author}", String(AFFILIATE_AUTHOR_RATE_BPS / 100)).replace("{platform}", String(AFFILIATE_PLATFORM_RATE_BPS / 100))}</p><p className="muted">{t.revenueNote}</p></div>;
}

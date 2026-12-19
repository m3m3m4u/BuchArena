import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { Icon } from "./icon";
import { StructuredData } from "./structured-data";
import { faqStructuredData } from "@/lib/schreibwerkstatt/domain/structured-data";
import { siteOrigin } from "@/lib/schreibwerkstatt/domain/site-url";
import { defaultLocale, type Locale } from "@/lib/schreibwerkstatt/i18n/config";

export function HomeFaq({ labels, locale = defaultLocale }: { labels: Dictionary["home"]["faq"]; locale?: Locale }) {
  return (
    <section id="faq" className="container home-faq" aria-labelledby="faq-title">
      <StructuredData data={faqStructuredData(siteOrigin(), locale, labels.items)} />
      <div className="home-faq-intro">
        <p className="eyebrow">{labels.eyebrow}</p>
        <h2 id="faq-title">{labels.title}</h2>
        <p className="home-faq-description">{labels.description}</p>
      </div>
      <div className="home-faq-questions">
        {labels.items.map((item) => (
          <details key={item.question} className="home-faq-item">
            <summary>{item.question}<Icon name="chevron" /></summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

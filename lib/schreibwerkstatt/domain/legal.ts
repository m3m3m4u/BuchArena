import { defaultLocale, type SupportedLocale } from "../i18n/config";

export type LegalDetails = {
  operator: string;
  address: string;
  country: string;
  email: string;
  phone: string;
  representative: string;
  register: string;
  vat: string;
  authority: string;
  professional: string;
  ownership: string;
  hosting: string;
  database: string;
  storage: string;
  ai: string;
  retention: string;
  privacyEmail: string;
};

export const DEFAULT_LEGAL_DETAILS: Omit<LegalDetails, "privacyEmail"> = {
  operator: "Matthias Gmeiner",
  address: "Herrengutgasse 16b\n6923 Lauterach",
  country: "Österreich",
  email: "info@erklaerung-und-mehr.org",
  phone: "",
  representative: "",
  register: "",
  vat: "",
  authority: "",
  professional: "",
  ownership: "",
  hosting:
    "Die Anwendung wird auf einer vom Betreiber verwalteten Serverinfrastruktur in der Europäischen Union betrieben. Technische Zugriffs- und Fehlerprotokolle werden nur so lange aufbewahrt, wie es für Betrieb, Fehlersuche und Missbrauchsabwehr erforderlich ist, und regelmäßig rotiert.",
  database:
    "Die MongoDB-Datenbank wird auf der vom Betreiber verwalteten Infrastruktur in der Europäischen Union betrieben. Es findet keine Weitergabe der Datenbankinhalte an externe Datenbankanbieter statt.",
  storage:
    "Hochgeladene Medien (Bilder, Videos, PDFs, Audiodateien) werden über eine verschlüsselte WebDAV-Verbindung in einer Storage Box der Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Deutschland (Verarbeitung in der EU) gespeichert. Zusätzlich hält der Anwendungsserver einen privaten Bild-Cache sowie Bildkopien und WebP-Varianten in der eigenen Datenbank vor.",
  ai:
    "Für ausdrücklich ausgelöste KI-Funktionen (Kurserstellung und Freitextbewertung) wird die OpenAI-API eingesetzt (Vertragspartner im EWR: OpenAI Ireland Limited, 1st Floor, The Liffey Trust Centre, 117-126 Sheriff Street Upper, Dublin 1, D01 YC43, Irland; Unterauftragsverarbeiter u. a. OpenAI, L.L.C., USA). Anfragen werden mit store: false gestellt; API-Eingaben werden laut Anbieterbedingungen standardmäßig nicht zum Modelltraining verwendet, können jedoch zur Missbrauchsabwehr kurzfristig (in der Regel bis zu 30 Tage) gespeichert werden. Bei einer Übermittlung in die USA stützt sich die Verarbeitung auf geeignete Garantien nach Art. 46 DSGVO (EU-Standardvertragsklauseln). Datenschutzhinweise: https://openai.com/policies/privacy-policy.",
  retention:
    "Konto-, Kurs- und Lerndaten werden gespeichert, solange dein Konto besteht oder soweit dies zur Vertragserfüllung, für ausgestellte Abschlussnachweise oder aufgrund gesetzlicher Aufbewahrungspflichten (in Österreich insbesondere 7 Jahre für steuer- und unternehmensrechtliche Belege nach § 132 BAO und § 212 UGB) erforderlich ist. Kurzlebige Einträge werden automatisch bereinigt: temporäre KI-Nutzungszähler und -Aufträge nach 2 Tagen, offene Affiliate-Besuche nach 30 Tagen, Rohdaten der freiwilligen Nutzungsstatistik nach 90 Tagen sowie abgelaufene Sitzungen und Rate-Limits. Wartungssicherungen (Backups) werden geschützt aufbewahrt und regelmäßig überschrieben. Eine Löschung deines Kontos kannst du jederzeit per E-Mail an info@erklaerung-und-mehr.org anfordern.",
};

/** Resolve public legal disclosures, allowing environment overrides per deployment. */
export function resolveLegalDetails(
  env: Record<string, string | undefined> = process.env,
  locale: SupportedLocale = defaultLocale,
): LegalDetails {
  void locale;
  const defaults = DEFAULT_LEGAL_DETAILS;
  const text = (key: string, fallback = "") => env[key]?.trim() || fallback;
  const email = text("LEGAL_EMAIL", DEFAULT_LEGAL_DETAILS.email);
  return {
    operator: text("LEGAL_OPERATOR", DEFAULT_LEGAL_DETAILS.operator),
    address: text("LEGAL_ADDRESS", DEFAULT_LEGAL_DETAILS.address).replace(/\\n/g, "\n"),
    country: text("LEGAL_COUNTRY", defaults.country),
    email,
    phone: text("LEGAL_PHONE", DEFAULT_LEGAL_DETAILS.phone),
    representative: text("LEGAL_REPRESENTATIVE", DEFAULT_LEGAL_DETAILS.representative),
    register: text("LEGAL_REGISTER", DEFAULT_LEGAL_DETAILS.register),
    vat: text("LEGAL_VAT_ID", DEFAULT_LEGAL_DETAILS.vat),
    authority: text("LEGAL_AUTHORITY", DEFAULT_LEGAL_DETAILS.authority),
    professional: text("LEGAL_PROFESSIONAL_RULES", DEFAULT_LEGAL_DETAILS.professional),
    ownership: text("LEGAL_OWNERSHIP", DEFAULT_LEGAL_DETAILS.ownership),
    hosting: text("LEGAL_HOSTING_DETAILS", defaults.hosting),
    database: text("LEGAL_DATABASE_DETAILS", defaults.database),
    storage: text("LEGAL_STORAGE_DETAILS", defaults.storage),
    ai: text("LEGAL_AI_DETAILS", defaults.ai),
    retention: text("LEGAL_RETENTION_DETAILS", defaults.retention),
    privacyEmail: text("LEGAL_PRIVACY_EMAIL", email),
  };
}

export function missingLegalDetails(
  details: LegalDetails,
  privacy = false,
  locale: SupportedLocale = defaultLocale,
): string[] {
  void locale;
  const labels = { operator: "Betreiber", address: "Anschrift", country: "Land", email: "E-Mail", hosting: "Hosting", database: "Datenbank", storage: "Speicher", ai: "KI", retention: "Speicherdauer" };
  const required: [keyof LegalDetails, string][] = [
    ["operator", labels.operator],
    ["address", labels.address],
    ["country", labels.country],
    ["email", labels.email],
  ];
  if (privacy) {
    required.push(
      ["hosting", labels.hosting],
      ["database", labels.database],
      ["storage", labels.storage],
      ["ai", labels.ai],
      ["retention", labels.retention],
    );
  }
  return required.filter(([key]) => !details[key]).map(([, label]) => label);
}

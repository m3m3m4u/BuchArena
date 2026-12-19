import "server-only";
import { getDictionary } from "./i18n/dictionary";
import { certificatePdf } from "./certificate-pdf-core";
import type { Certificate } from "./domain/certificate";
import { siteOrigin } from "./domain/site-url";

export { certificatePdf };

export function renderCertificatePdf(certificate: Certificate, baseUrl = siteOrigin()) {
  return certificatePdf(certificate, baseUrl, getDictionary().certificates);
}

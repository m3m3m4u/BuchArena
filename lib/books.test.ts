import assert from "node:assert/strict";
import test from "node:test";
import {
  applyAmazonOverride,
  extractAmazonAsin,
  extractBuyLinksFromEntry,
  isAmazonLink,
  normalizeBuyLinkUrl,
  sanitizeBuyLinks,
  toAmazonAffiliateUrl,
} from "./books";

test("normalizeBuyLinkUrl akzeptiert gültige URLs unverändert und ergänzt fehlendes https://", () => {
  assert.equal(
    normalizeBuyLinkUrl("https://www.amazon.de/dp/3695748915"),
    "https://www.amazon.de/dp/3695748915",
  );
  assert.equal(
    normalizeBuyLinkUrl("https://förderkreis-literatur.de/produkt/heilgemaelde-fuer-dein-geheiltes-miteinander/"),
    "https://förderkreis-literatur.de/produkt/heilgemaelde-fuer-dein-geheiltes-miteinander/",
  );
  assert.equal(
    normalizeBuyLinkUrl("www.buchschmiede.at"),
    "https://www.buchschmiede.at",
  );
  assert.equal(
    normalizeBuyLinkUrl("www. maria-gooss.de"),
    "https://www.maria-gooss.de",
  );
  assert.equal(
    normalizeBuyLinkUrl("htttps://www.maren-thunert-autorin.de"),
    "https://www.maren-thunert-autorin.de",
  );
});

test("normalizeBuyLinkUrl lehnt ungültige Eingaben, E-Mails, HTML und Nicht-HTTP-Schemas ab", () => {
  assert.equal(normalizeBuyLinkUrl(""), null);
  assert.equal(normalizeBuyLinkUrl("Print:"), null);
  assert.equal(normalizeBuyLinkUrl("E-Book (pdf)"), null);
  assert.equal(normalizeBuyLinkUrl("überall im Buchhandel"), null);
  assert.equal(normalizeBuyLinkUrl("ulrichland@gmx.de"), null);
  assert.equal(normalizeBuyLinkUrl("=1Q1YHG82R8MSJ&dib=abc"), null);
  assert.equal(normalizeBuyLinkUrl("javascript:alert(1)"), null);
  assert.equal(normalizeBuyLinkUrl("about:blank"), null);
  assert.equal(normalizeBuyLinkUrl("mailto:autor@example.com"), null);
  assert.equal(normalizeBuyLinkUrl("Jahr\tChina\tVietnam"), null);
  assert.equal(normalizeBuyLinkUrl("<!-- ### Begin BoD ShopWidget -->"), null);
});

test("extractBuyLinksFromEntry bereinigt Labels vor/nach URLs und trennt Mehrfach-URLs", () => {
  assert.deepEqual(
    extractBuyLinksFromEntry("Amazon: https://amzn.eu/d/0dl3JbnR"),
    ["https://amzn.eu/d/0dl3JbnR"],
  );
  assert.deepEqual(
    extractBuyLinksFromEntry("Softcover: https://shop.tredition.com/booktitle/Stella_Magicae/W-228-580-154"),
    ["https://shop.tredition.com/booktitle/Stella_Magicae/W-228-580-154"],
  );
  assert.deepEqual(
    extractBuyLinksFromEntry(":  https://www.morawa.at/detail/ISBN-9783859482029/Habegger-Catherine/Die-Freundschafts-Höhle"),
    ["https://www.morawa.at/detail/ISBN-9783859482029/Habegger-Catherine/Die-Freundschafts-Höhle"],
  );
  assert.deepEqual(
    extractBuyLinksFromEntry("https://amzn.eu/d/0bHqlkOB   TACHENBUCH"),
    ["https://amzn.eu/d/0bHqlkOB"],
  );
  assert.deepEqual(
    extractBuyLinksFromEntry("https://amzn.eu/d/08shGiag https://www.thalia.de/shop/home/artikeldetails/A1079475314"),
    [
      "https://amzn.eu/d/08shGiag",
      "https://www.thalia.de/shop/home/artikeldetails/A1079475314",
    ],
  );
  assert.deepEqual(
    extractBuyLinksFromEntry("https://www.thalia.de/shop/home/artikeldetails/A1078981007https://www.amazon.de/Harz-Nieren-Kriminalroman-Roland-Lange/dp/3839281318/"),
    [
      "https://www.thalia.de/shop/home/artikeldetails/A1078981007",
      "https://www.amazon.de/Harz-Nieren-Kriminalroman-Roland-Lange/dp/3839281318/",
    ],
  );
  assert.deepEqual(
    sanitizeBuyLinks(["https://link.amazon/B0i2Sm304https://link.amazon/B0i2Sm304"]),
    ["https://link.amazon/B0i2Sm304"],
  );
});

test("extractBuyLinksFromEntry zerreißt keine Redirect-URLs und ignoriert BoD-Widgets und Reintext", () => {
  const googleRedirect =
    "https://www.google.com/url?sa=t&source=web&rct=j&opi=89978449&url=https://shop.autorenwelt.de/products/berlin-summer-love-von-lennard-roven%3Fsrsltid%3DAfmBOor9HcVJZ6b6Ik161W-xcZpmTiLdV-pwVF43u_6bOsbTHW1r9Mhu";
  assert.deepEqual(extractBuyLinksFromEntry(googleRedirect), [googleRedirect]);

  assert.deepEqual(
    extractBuyLinksFromEntry("Abholbar: www.seeseiten.at"),
    ["https://www.seeseiten.at"],
  );
  assert.deepEqual(
    extractBuyLinksFromEntry("www. maria-gooss.de"),
    ["https://www.maria-gooss.de"],
  );

  const bodWidget =
    '<div id="bodShopWidget_4984571_print" class="bodShopWidget"></div><script type="text/javascript">script.src="https://assets.bod.com/shopwidget/build/js/v1.1/shopWidget.min.js";</script>';
  assert.deepEqual(extractBuyLinksFromEntry(bodWidget), []);

  assert.deepEqual(extractBuyLinksFromEntry("Print:"), []);
  assert.deepEqual(extractBuyLinksFromEntry("E-Book (pdf)"), []);
  assert.deepEqual(extractBuyLinksFromEntry("überall im Buchhandel"), []);
  assert.deepEqual(extractBuyLinksFromEntry("ulrichland@gmx.de"), []);
  assert.deepEqual(extractBuyLinksFromEntry("=1Q1YHG82R8MSJ&dib=eyJ2IjoiMSJ9"), []);
});

test("applyAmazonOverride ignoriert kaputte Overrides und bewahrt gültigen Amazon-Link", () => {
  assert.deepEqual(
    applyAmazonOverride(
      ["https://amzn.eu/d/08zWMRZ5"],
      "Jahr\tChina\tVietnam\tIndonesien\t1961\t3,000",
    ),
    ["https://amzn.eu/d/08zWMRZ5"],
  );
  assert.deepEqual(
    applyAmazonOverride(
      ["Amazon: https://amzn.eu/d/0dl3JbnR", "Thalia: https://www.thalia.de/shop/home/artikeldetails/A1068358757"],
      "https://amzn.to/4rjXOER",
    ),
    [
      "https://amzn.to/4rjXOER",
      "https://www.thalia.de/shop/home/artikeldetails/A1068358757",
    ],
  );
});

test("isAmazonLink erkennt Amazon-Domains inkl. link.amazon und lehnt Nicht-URLs ab", () => {
  assert.equal(isAmazonLink("https://www.amazon.de/dp/3695748915"), true);
  assert.equal(isAmazonLink("https://amzn.eu/d/0dl3JbnR"), true);
  assert.equal(isAmazonLink("https://amzn.to/4rjXOER"), true);
  assert.equal(isAmazonLink("https://link.amazon/B05ho9dt8"), true);
  assert.equal(isAmazonLink("https://www.thalia.de/shop/home/artikeldetails/A1068358757"), false);
  assert.equal(isAmazonLink("überall im Buchhandel"), false);
});

test("toAmazonAffiliateUrl wandelt deutsche Amazon-Links in Affiliate-Links mit eigenem Tag um", () => {
  assert.equal(
    toAmazonAffiliateUrl("https://www.amazon.de/dp/B0DNRCP7SJ", "erklaerung-21"),
    "https://www.amazon.de/dp/B0DNRCP7SJ?tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl(
      "https://www.amazon.de/Auf-diesem-Pfad-Monalishan-Santhalingam/dp/3759786057/ref=sr_1_1?dib=abc",
      "erklaerung-21",
    ),
    "https://www.amazon.de/dp/3759786057?tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://www.amazon.de/gp/product/3695748915?th=1", "erklaerung-21"),
    "https://www.amazon.de/dp/3695748915?tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://www.amazon.de/gp/aw/d/B0G2F5MD7K", "erklaerung-21"),
    "https://www.amazon.de/dp/B0G2F5MD7K?tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl(
      "https://www.amazon.de/dp/3819016790?tag=lovelybooks-rdetail-21&linkCode=ll2",
      "erklaerung-21",
    ),
    "https://www.amazon.de/dp/3819016790?tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://www.amazon.de/s?k=9783401063478", "erklaerung-21"),
    "https://www.amazon.de/s?k=9783401063478&tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://smile.amazon.de/dp/3819016790", "erklaerung-21"),
    "https://www.amazon.de/dp/3819016790?tag=erklaerung-21",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://www.amazon.com/Banished-Heart-Giulia-Eric-German/dp/3759836038", "erklaerung-21"),
    "https://www.amazon.com/Banished-Heart-Giulia-Eric-German/dp/3759836038",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://www.amazon.fr/dp/B0BPMHCCK6/?tag=cactumanagser-21", "erklaerung-21"),
    "https://www.amazon.fr/dp/B0BPMHCCK6/?tag=cactumanagser-21",
  );
  assert.equal(
    toAmazonAffiliateUrl("https://www.thalia.de/shop/home/artikeldetails/A1068358757", "erklaerung-21"),
    "https://www.thalia.de/shop/home/artikeldetails/A1068358757",
  );
  assert.equal(extractAmazonAsin("/dp/product/B012345678"), "B012345678");
});

test("applyAmazonOverride taggt ohne Override alle Amazon-Links und bei Override alle weiteren Amazon-Links", () => {
  assert.deepEqual(
    applyAmazonOverride(
      [
        "https://www.amazon.de/dp/3759786057",
        "https://www.thalia.de/shop/home/artikeldetails/A1073033891",
        "https://www.amazon.de/dp/B0FNLRK3SK?tag=fremd-21",
      ],
      undefined,
      "erklaerung-21",
    ),
    [
      "https://www.amazon.de/dp/3759786057?tag=erklaerung-21",
      "https://www.thalia.de/shop/home/artikeldetails/A1073033891",
      "https://www.amazon.de/dp/B0FNLRK3SK?tag=erklaerung-21",
    ],
  );

  assert.deepEqual(
    applyAmazonOverride(
      [
        "https://www.amazon.de/dp/3759786057",
        "https://www.amazon.de/dp/B0FNLRK3SK",
      ],
      "https://amzn.to/4rjXOER",
      "erklaerung-21",
    ),
    [
      "https://amzn.to/4rjXOER",
      "https://www.amazon.de/dp/B0FNLRK3SK?tag=erklaerung-21",
    ],
  );
});

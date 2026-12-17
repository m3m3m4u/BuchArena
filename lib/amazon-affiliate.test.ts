import assert from "node:assert/strict";
import test from "node:test";
import {
  affiliatizeAmazonUrl,
  affiliatizeBuyLinks,
  isAmazonShortlink,
  resolveAmazonShortlink,
} from "./amazon-affiliate";

function mockRedirectFetch(routes: Record<string, { status: number; location?: string }>) {
  const calls: Array<{ url: string; method?: string; redirect?: string }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method, redirect: init?.redirect });
    const match = routes[url];
    if (!match) {
      return new Response(null, { status: 404 });
    }
    return new Response(null, {
      status: match.status,
      headers: match.location ? { location: match.location } : undefined,
    });
  }) as typeof fetch;
  return { fetchImpl, calls };
}

test("isAmazonShortlink erkennt Amazon-Kurzlinks zuverlässig", () => {
  assert.equal(isAmazonShortlink("https://amzn.eu/d/0dl3JbnR"), true);
  assert.equal(isAmazonShortlink("https://amzn.to/4rGFvJb"), true);
  assert.equal(isAmazonShortlink("https://link.amazon/B05ho9dt8"), true);
  assert.equal(isAmazonShortlink("https://www.amazon.de/dp/3741238376"), false);
  assert.equal(isAmazonShortlink("https://www.thalia.de/shop/home/artikeldetails/A1068358757"), false);
});

test("resolveAmazonShortlink verwendet GET mit redirect:manual und löst amzn.eu/amzn.to/link.amazon auf", async () => {
  const { fetchImpl, calls } = mockRedirectFetch({
    "https://amzn.eu/d/0dl3JbnR": {
      status: 301,
      location: "https://www.amazon.de/dp/3741238376?ref=cm_sw_r_ffobk",
    },
    "https://amzn.to/4rGFvJb": {
      status: 301,
      location: "https://www.amazon.de/dp/B0DRB1QHC1?linkCode=ml1&tag=catspalast-21",
    },
    "https://link.amazon/B05ho9dt8": {
      status: 302,
      location: "https://amzlinks.in/B05ho9dt8",
    },
    "https://amzlinks.in/B05ho9dt8": {
      status: 302,
      location: "https://www.amazon.de/dp/3696719609?th=1&tag=fremd-21",
    },
  });

  assert.equal(
    await affiliatizeAmazonUrl("https://amzn.eu/d/0dl3JbnR", { tag: "erklaerung-21", fetchImpl }),
    "https://www.amazon.de/dp/3741238376?tag=erklaerung-21",
  );
  assert.equal(
    await affiliatizeAmazonUrl("https://amzn.to/4rGFvJb", { tag: "erklaerung-21", fetchImpl }),
    "https://www.amazon.de/dp/B0DRB1QHC1?tag=erklaerung-21",
  );
  assert.equal(
    await affiliatizeAmazonUrl("https://link.amazon/B05ho9dt8", { tag: "erklaerung-21", fetchImpl }),
    "https://www.amazon.de/dp/3696719609?tag=erklaerung-21",
  );

  assert.ok(calls.length === 4);
  for (const call of calls) {
    assert.equal(call.method, "GET");
    assert.equal(call.redirect, "manual");
  }
});

test("resolveAmazonShortlink blockiert nicht erlaubte Redirect-Ziele und fängt Netzwerkfehler ab", async () => {
  const { fetchImpl } = mockRedirectFetch({
    "https://amzn.to/evil": {
      status: 302,
      location: "http://127.0.0.1:8080/internal",
    },
    "https://amzn.to/other": {
      status: 302,
      location: "https://evil.example.com/phishing",
    },
  });

  assert.equal(await resolveAmazonShortlink("https://amzn.to/evil", { fetchImpl }), null);
  assert.equal(await resolveAmazonShortlink("https://amzn.to/other", { fetchImpl }), null);
  assert.equal(
    await affiliatizeAmazonUrl("https://amzn.to/evil", { tag: "erklaerung-21", fetchImpl }),
    "https://amzn.to/evil",
  );

  const failingFetch = (async () => {
    throw new Error("Network failure");
  }) as unknown as typeof fetch;

  assert.equal(
    await affiliatizeAmazonUrl("https://amzn.eu/d/timeout", {
      tag: "erklaerung-21",
      fetchImpl: failingFetch,
    }),
    "https://amzn.eu/d/timeout",
  );
});

test("affiliatizeBuyLinks bereinigt, löst Kurzlinks auf, behält Fremdshops und dedupliziert", async () => {
  const { fetchImpl } = mockRedirectFetch({
    "https://amzn.eu/d/0dl3JbnR": {
      status: 301,
      location: "https://www.amazon.de/dp/3741238376",
    },
  });

  const result = await affiliatizeBuyLinks(
    [
      "Amazon: https://amzn.eu/d/0dl3JbnR",
      "https://www.amazon.de/Leon-Milan/dp/3741238376/ref=sr_1_1",
      "https://www.thalia.de/shop/home/artikeldetails/A1068358757",
    ],
    { tag: "erklaerung-21", fetchImpl },
  );

  assert.deepEqual(result, [
    "https://www.amazon.de/dp/3741238376?tag=erklaerung-21",
    "https://www.thalia.de/shop/home/artikeldetails/A1068358757",
  ]);
});

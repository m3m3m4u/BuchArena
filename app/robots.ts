import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/admin/",
          "/api/auth/",
          "/api/messages/",
          "/api/support/",
          "/api/analytics/",
          "/api/editor/",
          "/api/social-media/",
          "/api/bucharena/",
          "/social-media/planer",
          "/auth",
          "/admin",
          "/profil",
          "/nachrichten",
          "/lesezeichen",
          "/meine-buecher",
        ],
      },
    ],
    sitemap: "https://bucharena.org/sitemap.xml",
  };
}

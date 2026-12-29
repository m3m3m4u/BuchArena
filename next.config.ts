import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_OUTPUT === "standalone" ? { output: "standalone" as const } : {}),
  poweredByHeader: false,
  serverExternalPackages: ["@napi-rs/canvas", "sharp"],
  async rewrites() {
    return [
      { source: "/r/:code", destination: "/schreibwerkstatt/empfehlung/:code" },
      { source: "/schreibwerkstatt/r/:code", destination: "/schreibwerkstatt/empfehlung/:code" },
    ];
  },
  outputFileTracingIncludes: {
    "/api/schreibwerkstatt/certificates/*/pdf": ["./assets/schreibwerkstatt/fonts/*", "./public/logo.png"],
  },
  experimental: {
    proxyClientMaxBodySize: "50mb",
    webpackBuildWorker: false,
    webpackMemoryOptimizations: true,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.your-storagebox.de",
      },
      {
        protocol: "https",
        hostname: "covers.openlibrary.org",
      },
      {
        protocol: "https",
        hostname: "*.media-amazon.com",
      },
      {
        protocol: "https",
        hostname: "images-na.ssl-images-amazon.com",
      },
    ],
  },
};

export default nextConfig;

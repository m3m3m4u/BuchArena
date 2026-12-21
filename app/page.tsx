import type { Metadata } from "next";
import HomeClient from "./home-client";

export const metadata: Metadata = {
  verification: {
    google: "5wQN3afBF4YffmP0UGVG6Hk-O8CJWlgoiby_PfDLUsA",
  },
  alternates: {
    canonical: "https://bucharena.org/",
    languages: {
      "de-DE": "https://bucharena.org/",
      "de-AT": "https://bucharena.org/",
      "de-CH": "https://bucharena.org/",
      "x-default": "https://bucharena.org/",
    },
  },
};

export default function HomePage() {
  return <HomeClient />;
}

import "server-only";
import StripeClient from "stripe";
import { PaymentError, paymentsAvailable, stripeKeyMatchesMode } from "./domain/payments";

export const stripePaymentsAvailable = () => paymentsAvailable(process.env);

export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !stripeKeyMatchesMode(process.env)) throw new PaymentError(503);
  return new StripeClient(key, {
    apiVersion: "2026-12-16.endive",
    maxNetworkRetries: 2,
    timeout: 10_000,
    appInfo: { name: "BuchArena Schreibwerkstatt", version: "1.0.0", url: "https://bucharena.org/schreibwerkstatt" },
  });
}

import { lookup } from "node:dns";
import type { LookupFunction } from "node:net";
import { Agent } from "undici";

/** Try both address families before sending a request body. No upload replay. */
export function createStorageDispatcher(resolve: LookupFunction = lookup) {
  return new Agent({
    // Hetzner Storage Box allows 10 concurrent connections shared across BuchArena services.
    connections: 3,
    pipelining: 1,
    autoSelectFamily: true,
    autoSelectFamilyAttemptTimeout: 250,
    connect: {
      lookup(hostname, options, callback) {
        resolve(hostname, { ...options, order: "ipv4first" }, callback);
      },
    },
  });
}

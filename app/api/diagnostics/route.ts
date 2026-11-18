import { handler, json, requireUser, assertSameOrigin } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rate-limit";
import { availableProviders, credentialsFor, probeProvider } from "@/lib/server/providers";

/**
 * POST /api/diagnostics: system-check rows for each configured AI provider (spec 02):
 * reachable or not, latency, and rate-limit headroom where the provider reports it.
 */
export const POST = handler(async (req) => {
  assertSameOrigin(req);
  const user = await requireUser(req);
  await rateLimit(`diag:${user._id.toHexString()}`, 5, 60, "System check runs at most 5 times a minute.");
  const providers = await availableProviders(user);
  const results = await Promise.all(
    providers.map(async ({ provider, source }) => {
      const creds = await credentialsFor(user, provider);
      if (!creds) return { provider, source, ok: false, message: "No key found.", latencyMs: 0 };
      const p = await probeProvider(provider, creds);
      return p.ok
        ? {
            provider,
            source,
            ok: true,
            latencyMs: p.latencyMs,
            models: p.models.length,
            rateLimitRemaining: p.rateLimitRemaining,
          }
        : {
            provider,
            source,
            ok: false,
            latencyMs: p.latencyMs,
            message: p.message,
            rateLimited: p.rateLimited,
          };
    }),
  );
  return json({ providers: results });
});

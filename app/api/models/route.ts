import { connection } from "next/server";
import type { UserDoc } from "@/lib/server/db";
import { handler, json, requireUser } from "@/lib/server/http";
import { availableProviders, modelsFor, PROVIDER_ORDER } from "@/lib/server/providers";
import { resolveSlot } from "@/lib/ai/router";
import { providerInfo, type ProviderId } from "@/lib/shared/providers";
import { LOCAL_ENGINES, SLOT_IDS, type SlotChoice, type SlotId } from "@/lib/shared/settings";
import type { ProviderModels, SlotOption } from "@/lib/shared/me";

// Which provider-listed models can serve the non-chat slots.
const MATCHERS: Record<"embeddings" | "tts" | "stt", Partial<Record<ProviderId, RegExp>>> = {
  embeddings: { mistral: /embed/i, gemini: /embed/i, openai: /embedding/i, ollama: /embed/i },
  tts: { openai: /tts/i, gemini: /tts/i, mistral: /tts/i, elevenlabs: /./, piper: /./ },
  stt: { groq: /whisper/i, openai: /whisper|transcribe/i, mistral: /voxtral/i },
};

async function slotOptions(
  user: UserDoc,
  providers: ProviderModels[],
): Promise<Record<SlotId, SlotOption[]>> {
  const out = {} as Record<SlotId, SlotOption[]>;
  const llm = providers.filter((p) => p.ok && providerInfo(p.provider)?.kind === "llm");
  for (const slot of ["main", "fast", "vision"] as const) {
    out[slot] = llm.flatMap((p) =>
      p.models.map((m) => ({ provider: p.provider, model: m, label: m, badge: null })),
    );
  }
  for (const slot of ["embeddings", "tts", "stt"] as const) {
    const local: SlotOption[] = LOCAL_ENGINES[slot].map((e) => ({
      ...e.choice,
      label: e.label,
      badge: e.badge,
    }));
    const remote: SlotOption[] = providers
      .filter((p) => p.ok && MATCHERS[slot][p.provider])
      .flatMap((p) =>
        p.allModels
          .filter((m) => MATCHERS[slot][p.provider]!.test(m))
          .map((m) => ({
            provider: p.provider,
            model: m,
            label: m,
            badge: providerInfo(p.provider)?.name ?? null,
          })),
      );
    out[slot] = [...local, ...remote];
  }
  void user;
  return out;
}

/**
 * GET /api/models: live model lists for every provider the user can call, what each task slot
 * resolves to (spec 03), the options each slot can use, and the main model for the header chip.
 */
export const GET = handler(async (req) => {
  await connection();
  const user = await requireUser(req);
  const available = (await availableProviders(user)).sort(
    (a, b) => PROVIDER_ORDER.indexOf(a.provider) - PROVIDER_ORDER.indexOf(b.provider),
  );
  const providers: ProviderModels[] = await Promise.all(
    available
      .filter(({ provider }) => providerInfo(provider)?.kind !== "search")
      .map(async ({ provider, source }) => ({ provider, source, ...(await modelsFor(user, provider)) })),
  );

  const slots = {} as Record<SlotId, (SlotChoice & { isDefault: boolean }) | null>;
  for (const slot of SLOT_IDS) slots[slot] = await resolveSlot(user, slot);

  const main = slots.main;
  return json({
    providers: providers.filter((p) => providerInfo(p.provider)?.kind === "llm"),
    slots,
    options: await slotOptions(user, providers),
    // Header chip (spec 02): the main model and whether its key works.
    selected: main ? { provider: main.provider, model: main.model } : null,
    selectedOk: Boolean(main),
  });
});

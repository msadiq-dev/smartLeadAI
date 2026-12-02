import type { AiTokenPricing } from '@/lib/env.server';

/**
 * Computes estimated request cost in minor currency units from per-million-token
 * input/output environment prices. Returns null when pricing env vars or token counts
 * are missing so callers never store fabricated prices.
 */
export function calculateAiCostMinorUnits(params: {
  inputTokens: number | null;
  outputTokens: number | null;
  pricing: AiTokenPricing | null;
}): number | null {
  if (!params.pricing) return null;
  if (
    params.inputTokens === null ||
    params.outputTokens === null ||
    !Number.isFinite(params.inputTokens) ||
    !Number.isFinite(params.outputTokens) ||
    params.inputTokens < 0 ||
    params.outputTokens < 0
  ) {
    return null;
  }

  const inputCost =
    (params.inputTokens / 1_000_000) * params.pricing.inputPricePerMtokMinor;
  const outputCost =
    (params.outputTokens / 1_000_000) * params.pricing.outputPricePerMtokMinor;

  return Math.round(inputCost + outputCost);
}

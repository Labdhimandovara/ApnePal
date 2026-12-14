import {
  composeAutomaticStyle,
  type DynamicStyleRegistry,
} from "@/features/trend-discovery/dynamicStyleRegistry";
import { evaluateStyleQuality } from "@/features/trend-discovery/qualityEvaluator";
import { findDuplicateOrFamilyMatches } from "@/features/trend-discovery/similarityEngine";
import type {
  DiscoveryJobConfig,
  DiscoveryJobResult,
  TrendSourceProvider,
} from "@/types/trendDiscovery";

/**
 * Modular TrendDiscoveryEngine:
 * Source discovery -> Validation -> Blueprint generation -> Similarity check ->
 * Quality evaluation -> Developer review queue ("needs_review").
 * Never auto-publishes unreviewed styles.
 */
export class TrendDiscoveryEngine {
  async runDiscoveryJob(
    providers: TrendSourceProvider[],
    registry: DynamicStyleRegistry,
    config: Partial<DiscoveryJobConfig> = {}
  ): Promise<DiscoveryJobResult> {
    const maxCandidates = config.maxCandidates ?? 10;
    const similarityThreshold = config.similarityThreshold ?? 0.86;

    const createdDraftIds: string[] = [];
    const skippedDuplicateIds: string[] = [];
    const rejectedQualityIds: string[] = [];
    let candidatesInspected = 0;

    for (const provider of providers) {
      if (
        config.sourceIds &&
        config.sourceIds.length > 0 &&
        !config.sourceIds.includes(provider.id)
      ) {
        continue;
      }

      const candidates = await provider.fetchCandidates();
      for (const candidate of candidates) {
        if (candidatesInspected >= maxCandidates) break;
        candidatesInspected += 1;

        const style = composeAutomaticStyle(candidate, "needs_review");
        if (registry.getById(style.id)) {
          skippedDuplicateIds.push(style.id);
          continue;
        }
        const quality = evaluateStyleQuality(style);
        if (!quality.passed) {
          rejectedQualityIds.push(style.id);
          continue;
        }

        const sim = findDuplicateOrFamilyMatches(
          style,
          registry.getAll(),
          similarityThreshold
        );
        if (sim.isDuplicate) {
          skippedDuplicateIds.push(style.id);
          continue;
        }

        registry.registerDraft(style);
        createdDraftIds.push(style.id);
      }
    }

    return {
      ranAt: new Date().toISOString(),
      candidatesInspected,
      createdDraftIds,
      skippedDuplicateIds,
      rejectedQualityIds,
    };
  }
}

export const sharedTrendDiscoveryEngine = new TrendDiscoveryEngine();

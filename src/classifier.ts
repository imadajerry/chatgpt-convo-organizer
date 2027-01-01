import type { ClassificationCandidate, ClassificationResult, ConversationSnapshot, OrganizerSettings } from "./types";

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Whole-word/phrase match. Plain `includes` made short keywords fire inside
 * unrelated words ("ml" in "html", "ios" in "curious", "oop" in "loop").
 */
export function containsKeyword(text: string, keyword: string): boolean {
  const needle = normalize(keyword);
  if (!needle) {
    return false;
  }
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}($|[^a-z0-9])`, "i").test(text);
}

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

export function classifyConversation(
  conversation: ConversationSnapshot,
  settings: OrganizerSettings
): ClassificationResult | null {
  const searchableText = settings.titleOnlyClassification ? conversation.title : `${conversation.title} ${conversation.text}`;
  const text = normalize(searchableText);
  const candidates: ClassificationCandidate[] = [];

  for (const [projectName, keywords] of Object.entries(settings.rules)) {
    // Keywords starting with "!" are exclusions: if one is present the
    // project is ruled out (e.g. "!java script" keeps Java from matching).
    const exclusions = keywords.filter((k) => k.startsWith("!")).map((k) => k.slice(1));
    const positives = keywords.filter((k) => !k.startsWith("!"));
    if (exclusions.some((keyword) => containsKeyword(text, keyword))) {
      continue;
    }
    const matchedKeywords = unique(positives.filter((keyword) => containsKeyword(text, keyword)));
    const boosts = settings.userKeywordBoosts[projectName] ?? {};
    const boostedScore = matchedKeywords.reduce((sum, keyword) => sum + (boosts[keyword] ?? 0), 0);
    const totalKeywords = Math.max(1, positives.length);
    const rawScore = matchedKeywords.length + boostedScore;
    const titleBonus = matchedKeywords.some((keyword) => containsKeyword(normalize(conversation.title), keyword)) ? 0.12 : 0;
    const densityBonus = settings.titleOnlyClassification ? 0 : Math.min(0.18, rawScore / Math.max(20, conversation.text.length / 140));
    const confidence = Math.max(0, Math.min(0.97, rawScore / totalKeywords + titleBonus + densityBonus));

    if (matchedKeywords.length > 0) {
      candidates.push({
        projectName: settings.projectAliases[projectName] ?? projectName,
        confidence,
        matchedKeywords,
        reason: `Matched ${matchedKeywords.length} keyword${matchedKeywords.length === 1 ? "" : "s"}: ${matchedKeywords.slice(0, 5).join(", ")}`
      });
    }
  }

  candidates.sort((a, b) => b.confidence - a.confidence);
  const best = candidates[0];
  if (!best) {
    return null;
  }

  return {
    ...best,
    alternatives: candidates.slice(1, 4)
  };
}

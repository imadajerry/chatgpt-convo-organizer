import type { ClassificationCandidate, ClassificationResult, ConversationSnapshot, OrganizerSettings } from "./types";

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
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
    const matchedKeywords = unique(
      keywords.filter((keyword) => text.includes(normalize(keyword)))
    );
    const boosts = settings.userKeywordBoosts[projectName] ?? {};
    const boostedScore = matchedKeywords.reduce((sum, keyword) => sum + (boosts[keyword] ?? 0), 0);
    const totalKeywords = Math.max(1, keywords.length);
    const rawScore = matchedKeywords.length + boostedScore;
    const titleBonus = matchedKeywords.some((keyword) => normalize(conversation.title).includes(normalize(keyword))) ? 0.12 : 0;
    const densityBonus = settings.titleOnlyClassification ? 0 : Math.min(0.18, rawScore / Math.max(20, conversation.text.length / 140));
    const confidence = Math.max(0, Math.min(0.97, rawScore / totalKeywords + titleBonus + densityBonus));

    if (matchedKeywords.length > 0) {
      candidates.push({
        projectName: settings.projectAliases[projectName] ?? projectName,
        confidence,
        matchedKeywords,
        reason: `Matched ${matchedKeywords.length} keyword${matchedKeywords.length === 1 ? "" : "s"}`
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

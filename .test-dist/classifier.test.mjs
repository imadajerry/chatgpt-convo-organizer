// tests/classifier.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

// src/classifier.ts
function normalize(value) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}
function unique(values) {
  return [...new Set(values)];
}
function classifyConversation(conversation, settings2) {
  const searchableText = settings2.titleOnlyClassification ? conversation.title : `${conversation.title} ${conversation.text}`;
  const text = normalize(searchableText);
  const candidates = [];
  for (const [projectName, keywords] of Object.entries(settings2.rules)) {
    const matchedKeywords = unique(
      keywords.filter((keyword) => text.includes(normalize(keyword)))
    );
    const boosts = settings2.userKeywordBoosts[projectName] ?? {};
    const boostedScore = matchedKeywords.reduce((sum, keyword) => sum + (boosts[keyword] ?? 0), 0);
    const totalKeywords = Math.max(1, keywords.length);
    const rawScore = matchedKeywords.length + boostedScore;
    const titleBonus = matchedKeywords.some((keyword) => normalize(conversation.title).includes(normalize(keyword))) ? 0.12 : 0;
    const densityBonus = settings2.titleOnlyClassification ? 0 : Math.min(0.18, rawScore / Math.max(20, conversation.text.length / 140));
    const confidence = Math.max(0, Math.min(0.97, rawScore / totalKeywords + titleBonus + densityBonus));
    if (matchedKeywords.length > 0) {
      candidates.push({
        projectName: settings2.projectAliases[projectName] ?? projectName,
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

// tests/classifier.test.ts
var settings = {
  rules: { Coding: ["typescript", "bug", "function"], Cooking: ["recipe", "oven"] },
  projectAliases: {},
  userKeywordBoosts: {},
  titleOnlyClassification: false
};
var convo = (title, text) => ({ title, text });
test("picks the matching project", () => {
  const r = classifyConversation(convo("Fix TypeScript bug", "my function throws"), settings);
  assert.equal(r?.projectName, "Coding");
  assert.ok(r.confidence > 0.5);
});
test("returns null when nothing matches", () => {
  assert.equal(classifyConversation(convo("Hello", "weather today"), settings), null);
});
test("title-only mode ignores body text", () => {
  const r = classifyConversation(convo("Hello", "recipe for the oven"), { ...settings, titleOnlyClassification: true });
  assert.equal(r, null);
});
test("applies project aliases", () => {
  const r = classifyConversation(convo("recipe", ""), { ...settings, projectAliases: { Cooking: "Kitchen" } });
  assert.equal(r?.projectName, "Kitchen");
});

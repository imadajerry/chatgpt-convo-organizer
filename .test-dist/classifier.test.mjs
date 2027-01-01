// tests/classifier.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";

// src/classifier.ts
function normalize(value) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}
function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function containsKeyword(text, keyword) {
  const needle = normalize(keyword);
  if (!needle) {
    return false;
  }
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}($|[^a-z0-9])`, "i").test(text);
}
function unique(values) {
  return [...new Set(values)];
}
function classifyConversation(conversation, settings2) {
  const searchableText = settings2.titleOnlyClassification ? conversation.title : `${conversation.title} ${conversation.text}`;
  const text = normalize(searchableText);
  const candidates = [];
  for (const [projectName, keywords] of Object.entries(settings2.rules)) {
    const exclusions = keywords.filter((k) => k.startsWith("!")).map((k) => k.slice(1));
    const positives = keywords.filter((k) => !k.startsWith("!"));
    if (exclusions.some((keyword) => containsKeyword(text, keyword))) {
      continue;
    }
    const matchedKeywords = unique(positives.filter((keyword) => containsKeyword(text, keyword)));
    const boosts = settings2.userKeywordBoosts[projectName] ?? {};
    const boostedScore = matchedKeywords.reduce((sum, keyword) => sum + (boosts[keyword] ?? 0), 0);
    const totalKeywords = Math.max(1, positives.length);
    const rawScore = matchedKeywords.length + boostedScore;
    const titleBonus = matchedKeywords.some((keyword) => containsKeyword(normalize(conversation.title), keyword)) ? 0.12 : 0;
    const densityBonus = settings2.titleOnlyClassification ? 0 : Math.min(0.18, rawScore / Math.max(20, conversation.text.length / 140));
    const confidence = Math.max(0, Math.min(0.97, rawScore / totalKeywords + titleBonus + densityBonus));
    if (matchedKeywords.length > 0) {
      candidates.push({
        projectName: settings2.projectAliases[projectName] ?? projectName,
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
test("short keywords do not match inside other words", () => {
  const s = { ...settings, rules: { ML: ["ml"], iOS: ["ios"] } };
  assert.equal(classifyConversation(convo("HTML and a curious loop", ""), s), null);
  assert.equal(classifyConversation(convo("my ML model", ""), s)?.projectName, "ML");
});
test("exclusion keywords (!) rule a project out", () => {
  const s = { ...settings, rules: { Java: ["java", "!java script"] } };
  assert.equal(classifyConversation(convo("java script question", ""), s), null);
  assert.equal(classifyConversation(convo("java servlet", ""), s)?.projectName, "Java");
});
test("reason lists matched keywords", () => {
  const r = classifyConversation(convo("typescript bug", ""), settings);
  assert.match(r.reason, /typescript/);
});

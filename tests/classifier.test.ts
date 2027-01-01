import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyConversation } from "../src/classifier";
import type { OrganizerSettings, ConversationSnapshot } from "../src/types";

const settings = {
  rules: { Coding: ["typescript", "bug", "function"], Cooking: ["recipe", "oven"] },
  projectAliases: {},
  userKeywordBoosts: {},
  titleOnlyClassification: false
} as unknown as OrganizerSettings;

const convo = (title: string, text: string) => ({ title, text }) as unknown as ConversationSnapshot;

test("picks the matching project", () => {
  const r = classifyConversation(convo("Fix TypeScript bug", "my function throws"), settings);
  assert.equal(r?.projectName, "Coding");
  assert.ok(r!.confidence > 0.5);
});

test("returns null when nothing matches", () => {
  assert.equal(classifyConversation(convo("Hello", "weather today"), settings), null);
});

test("title-only mode ignores body text", () => {
  const r = classifyConversation(convo("Hello", "recipe for the oven"), { ...settings, titleOnlyClassification: true } as OrganizerSettings);
  assert.equal(r, null);
});

test("applies project aliases", () => {
  const r = classifyConversation(convo("recipe", ""), { ...settings, projectAliases: { Cooking: "Kitchen" } } as OrganizerSettings);
  assert.equal(r?.projectName, "Kitchen");
});

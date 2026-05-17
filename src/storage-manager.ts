import { DEFAULT_SETTINGS, STORAGE_KEYS } from "./config";
import type { BatchReviewSession, BatchUiPosition, ConversationDecision, OrganizerSettings } from "./types";

function readStorage<T>(key: string): Promise<T | undefined> {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => resolve(result[key] as T | undefined));
  });
}

function writeStorage<T>(key: string, value: T): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set({ [key]: value }, () => {
      const error = chrome.runtime.lastError;
      if (error) {
        reject(new Error(error.message));
        return;
      }
      resolve();
    });
  });
}

function removeStorage(keys: string[]): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.remove(keys, () => resolve());
  });
}

export function cloneDefaultSettings(): OrganizerSettings {
  return {
    ...DEFAULT_SETTINGS,
    rules: { ...DEFAULT_SETTINGS.rules },
    projectAliases: { ...DEFAULT_SETTINGS.projectAliases },
    ignoredConversationIds: [...DEFAULT_SETTINGS.ignoredConversationIds],
    userKeywordBoosts: { ...DEFAULT_SETTINGS.userKeywordBoosts }
  };
}

export async function getSettings(): Promise<OrganizerSettings> {
  const saved = await readStorage<Partial<OrganizerSettings>>(STORAGE_KEYS.settings);
  return {
    ...cloneDefaultSettings(),
    ...saved,
    rules: { ...DEFAULT_SETTINGS.rules, ...(saved?.rules ?? {}) },
    projectAliases: { ...DEFAULT_SETTINGS.projectAliases, ...(saved?.projectAliases ?? {}) },
    userKeywordBoosts: { ...DEFAULT_SETTINGS.userKeywordBoosts, ...(saved?.userKeywordBoosts ?? {}) },
    ignoredConversationIds: saved?.ignoredConversationIds ?? DEFAULT_SETTINGS.ignoredConversationIds
  };
}

export async function saveSettings(settings: OrganizerSettings): Promise<void> {
  await writeStorage(STORAGE_KEYS.settings, settings);
}

export async function clearOrganizerData(): Promise<void> {
  await removeStorage(Object.values(STORAGE_KEYS));
}

export async function getDecisions(): Promise<Record<string, ConversationDecision>> {
  return (await readStorage<Record<string, ConversationDecision>>(STORAGE_KEYS.decisions)) ?? {};
}

export async function saveDecision(conversationId: string, decision: ConversationDecision): Promise<void> {
  const decisions = await getDecisions();
  decisions[conversationId] = decision;
  await writeStorage(STORAGE_KEYS.decisions, decisions);
}

export async function getLastReviewSession(): Promise<BatchReviewSession | null> {
  return (await readStorage<BatchReviewSession>(STORAGE_KEYS.lastReviewSession)) ?? null;
}

export async function saveLastReviewSession(session: BatchReviewSession): Promise<void> {
  await writeStorage(STORAGE_KEYS.lastReviewSession, session);
}

export async function getProjectCatalog(): Promise<string[]> {
  return (await readStorage<string[]>(STORAGE_KEYS.projectCatalog)) ?? [];
}

export async function saveProjectCatalog(projectNames: string[]): Promise<void> {
  const uniqueNames = [...new Set(projectNames.map((name) => name.trim()).filter(Boolean))];
  await writeStorage(STORAGE_KEYS.projectCatalog, uniqueNames);
}

export async function getBatchUiPosition(): Promise<BatchUiPosition | null> {
  return (await readStorage<BatchUiPosition>(STORAGE_KEYS.batchUiPosition)) ?? null;
}

export async function saveBatchUiPosition(position: BatchUiPosition): Promise<void> {
  await writeStorage(STORAGE_KEYS.batchUiPosition, position);
}

export async function learnKeywordBoost(projectName: string, keywords: string[], delta: number): Promise<void> {
  const settings = await getSettings();
  const boosts = settings.userKeywordBoosts[projectName] ?? {};
  for (const keyword of keywords) {
    boosts[keyword] = Math.max(0, Math.min(5, (boosts[keyword] ?? 0) + delta));
  }
  settings.userKeywordBoosts[projectName] = boosts;
  await saveSettings(settings);
}

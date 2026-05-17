import type { OrganizerSettings } from "./types";

export const DEFAULT_RULES = {
  "Shopify Dev": ["shopify", "liquid", "theme", "variant"],
  "Accessibility AI": ["wcag", "accessibility", "screen reader", "aria", "hackathon"],
  Basketball: ["basketball", "dribble", "defense", "mid-range", "shot"],
  Writing: ["lyrics", "song", "writing", "story"]
};

export const DEFAULT_SETTINGS: OrganizerSettings = {
  enabled: true,
  dryRun: true,
  debug: false,
  titleOnlyClassification: false,
  autoScrollSidebar: false,
  autoCreateProjects: true,
  autoMoveThreshold: 0.85,
  approvalThreshold: 0.55,
  minMessages: 2,
  inactivityDebounceMs: 6000,
  rules: DEFAULT_RULES,
  projectAliases: {},
  ignoredConversationIds: [],
  userKeywordBoosts: {}
};

export const STORAGE_KEYS = {
  settings: "organizer.settings",
  decisions: "organizer.decisions",
  lastReviewSession: "organizer.lastReviewSession",
  projectCatalog: "organizer.projectCatalog",
  batchUiPosition: "organizer.batchUiPosition",
  logs: "organizer.logs"
} as const;

export type RuleConfig = Record<string, string[]>;

export interface OrganizerSettings {
  enabled: boolean;
  dryRun: boolean;
  debug: boolean;
  titleOnlyClassification: boolean;
  autoScrollSidebar: boolean;
  autoCreateProjects: boolean;
  /** Try ChatGPT's own move request first; fall back to clicking menus. */
  useDirectMove: boolean;
  autoMoveThreshold: number;
  approvalThreshold: number;
  minMessages: number;
  inactivityDebounceMs: number;
  rules: RuleConfig;
  projectAliases: Record<string, string>;
  ignoredConversationIds: string[];
  userKeywordBoosts: Record<string, Record<string, number>>;
}

export interface ConversationSnapshot {
  id: string;
  url: string;
  title: string;
  messages: string[];
  text: string;
  messageCount: number;
  fingerprint: string;
}

export interface ClassificationCandidate {
  projectName: string;
  confidence: number;
  matchedKeywords: string[];
  reason: string;
}

export interface ClassificationResult extends ClassificationCandidate {
  alternatives: ClassificationCandidate[];
}

export interface ProjectInfo {
  name: string;
  /** `g-p-…` id parsed from the sidebar link, when available. */
  id?: string;
  elementText: string;
}

export interface ConversationDecision {
  fingerprint: string;
  projectName: string;
  action: "approved" | "rejected" | "skipped" | "auto-moved" | "uncategorized";
  decidedAt: number;
  dryRun?: boolean;
}

export interface SidebarConversationLink {
  id: string;
  title: string;
  url: string;
}

export interface BatchStats {
  total: number;
  processed: number;
  moved: number;
  skipped: number;
  ambiguous: number;
  failed: number;
}

export interface BatchResult {
  title: string;
  outcome: string;
  projectName?: string;
  confidence?: number;
  /** Why the chat was sorted this way (matched keywords). */
  reason?: string;
  /** True when nothing was really moved (dry run), so the UI says "would move". */
  dryRun?: boolean;
}

export interface ReviewMoveCandidate {
  conversationId: string;
  url: string;
  fingerprint: string;
  title: string;
  suggestedProjectName: string;
  confidence?: number;
  reason: string;
  matchedKeywords: string[];
  alternatives: string[];
  existingProjects: string[];
}

export interface ReviewNewProjectSuggestion {
  name: string;
  reason: string;
  sourceTitles: string[];
}

export interface BatchReviewSession {
  moved: BatchResult[];
  uncategorized: ReviewMoveCandidate[];
  newProjects: ReviewNewProjectSuggestion[];
}

export interface BatchUiPosition {
  left: number;
  top: number;
}

import { classifyConversation } from "./classifier";
import { ConversationObserver, getConversationSnapshot } from "./conversation-detector";
import { discoverProjects, findExistingProject, setKnownProjectNames } from "./project-manager";
import { showApprovalCard } from "./approval-ui";
import { mountBatchUi } from "./batch-ui";
import { showBatchReviewModal } from "./review-ui";
import { logger } from "./logger";
import {
  getDecisions,
  getBatchUiPosition,
  getLastReviewSession,
  getProjectCatalog,
  getSettings,
  learnKeywordBoost,
  saveBatchUiPosition,
  saveDecision,
  saveLastReviewSession,
  saveProjectCatalog,
  saveSettings
} from "./storage-manager";
import { createEmptyBatchStats, getSidebarConversations, navigateToConversation } from "./sidebar-batch";
import { createProject, moveConversationToProject, runSelfTest } from "./ui-automation";
import { showToast } from "./toast";
import type {
  BatchResult,
  BatchReviewSession,
  BatchStats,
  ClassificationResult,
  ConversationDecision,
  ConversationSnapshot,
  OrganizerSettings,
  ReviewMoveCandidate,
  ReviewNewProjectSuggestion
} from "./types";

let settings: OrganizerSettings;
let observer: ConversationObserver | null = null;
let processing = false;
let batchRunning = false;
let stopBatchRequested = false;
let latestReviewSession: BatchReviewSession = { moved: [], uncategorized: [], newProjects: [] };
const processedFingerprints = new Set<string>();

type ProcessOutcome = "moved" | "approved" | "skipped" | "uncategorized" | "already-processed" | "not-ready" | "failed";

interface ProcessReport extends BatchResult {
  outcome: ProcessOutcome;
  conversationId?: string;
  url?: string;
  fingerprint?: string;
  reviewCandidate?: ReviewMoveCandidate;
}

const TITLE_STOP_WORDS = new Set([
  "and",
  "the",
  "for",
  "with",
  "from",
  "that",
  "this",
  "chat",
  "help",
  "new",
  "create",
  "make",
  "build",
  "using",
  "about"
]);

async function refreshProjectCatalog(): Promise<void> {
  const discovered = discoverProjects(true).map((project) => project.name);
  const saved = await getProjectCatalog();
  const merged = [...new Set([...saved, ...discovered].map((name) => name.trim()).filter(Boolean))];
  setKnownProjectNames(merged);
  await saveProjectCatalog(merged);
}

function titleCase(value: string): string {
  return value
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function deriveProjectNameFromTitle(title: string): string {
  const words = title
    .replace(/[^a-zA-Z0-9 ]+/g, " ")
    .split(/\s+/)
    .map((word) => word.trim())
    .filter((word) => word.length > 2 && !TITLE_STOP_WORDS.has(word.toLowerCase()))
    .slice(0, 4);
  return titleCase(words.join(" ")).slice(0, 48) || "Imported Chats";
}

function deriveKeywordsFromTitles(titles: string[]): string[] {
  const counts = new Map<string, number>();
  for (const title of titles) {
    const words = title
      .replace(/[^a-zA-Z0-9 ]+/g, " ")
      .split(/\s+/)
      .map((word) => word.toLowerCase())
      .filter((word) => word.length > 3 && !TITLE_STOP_WORDS.has(word));
    for (const word of new Set(words)) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([word]) => word)
    .slice(0, 8);
}

function createReviewCandidate(conversation: ConversationSnapshot, result: ClassificationResult | null): ReviewMoveCandidate {
  const existingProjects = discoverProjects(true).map((project) => project.name);
  const candidate: ReviewMoveCandidate = {
    conversationId: conversation.id,
    url: conversation.url,
    fingerprint: conversation.fingerprint,
    title: conversation.title,
    suggestedProjectName: result?.projectName ?? deriveProjectNameFromTitle(conversation.title),
    reason: result ? result.reason : "No keyword rule matched. Suggested from chat title.",
    matchedKeywords: result?.matchedKeywords ?? [],
    alternatives: result?.alternatives.map((candidate) => candidate.projectName) ?? [],
    existingProjects
  };
  if (result) {
    candidate.confidence = result.confidence;
  }
  return candidate;
}

function buildBatchReviewSession(reports: ProcessReport[]): BatchReviewSession {
  const moved = reports.filter((report) => report.outcome === "moved" || report.outcome === "approved");
  const uncategorized = reports
    .filter((report) => report.outcome === "uncategorized" && report.reviewCandidate)
    .map((report) => report.reviewCandidate!);
  const newProjectMap = new Map<string, ReviewNewProjectSuggestion>();

  for (const candidate of uncategorized) {
    if (findExistingProject(candidate.suggestedProjectName, discoverProjects(true))) {
      continue;
    }
    const existing = newProjectMap.get(candidate.suggestedProjectName);
    if (existing) {
      existing.sourceTitles.push(candidate.title);
    } else {
      newProjectMap.set(candidate.suggestedProjectName, {
        name: candidate.suggestedProjectName,
        reason: candidate.confidence
          ? `Suggested from a low-confidence classification at ${Math.round(candidate.confidence * 100)}%.`
          : "Suggested from uncategorized chat titles.",
        sourceTitles: [candidate.title]
      });
    }
  }

  return {
    moved,
    uncategorized,
    newProjects: [...newProjectMap.values()]
  };
}

async function recordDecision(
  conversation: ConversationSnapshot,
  result: ClassificationResult,
  action: ConversationDecision["action"],
  projectName = result.projectName
): Promise<void> {
  await saveDecision(conversation.id, {
    fingerprint: conversation.fingerprint,
    projectName,
    action,
    decidedAt: Date.now(),
    dryRun: settings.dryRun
  });
}

async function maybeMove(
  conversation: ConversationSnapshot,
  result: ClassificationResult,
  projectName: string,
  action: ConversationDecision["action"] = "auto-moved"
): Promise<boolean> {
  const project = findExistingProject(projectName, discoverProjects(true));
  const finalProjectName = project?.name ?? projectName;
  const moved = await moveConversationToProject(finalProjectName, {
    dryRun: settings.dryRun,
    autoCreateProjects: settings.autoCreateProjects,
    useDirectMove: settings.useDirectMove
  });

  if (moved) {
    if (!settings.dryRun) {
      await recordDecision(conversation, result, action, finalProjectName);
    }
  }
  return moved;
}

async function waitForReadyConversation(expectedId?: string): Promise<ConversationSnapshot | null> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 12000) {
    const conversation = getConversationSnapshot();
    const idMatches = !expectedId || conversation?.id === expectedId;
    if (conversation && idMatches && conversation.messageCount >= settings.minMessages) {
      return conversation;
    }
    await new Promise((resolve) => window.setTimeout(resolve, 350));
  }
  return null;
}

async function processCurrentConversation(options: { force?: boolean; source: "auto" | "batch" }): Promise<ProcessReport> {
  const conversation = getConversationSnapshot();
  if (!conversation || conversation.messageCount < settings.minMessages) {
    return { title: conversation?.title ?? "Current chat", outcome: "not-ready" };
  }

  if (settings.ignoredConversationIds.includes(conversation.id)) {
    return { title: conversation.title, outcome: "skipped" };
  }
  if (!options.force && processedFingerprints.has(conversation.fingerprint)) {
    return { title: conversation.title, outcome: "already-processed" };
  }

  try {
    const decisions = await getDecisions();
    const previous = decisions[conversation.id];
    const previousWasRealMove = previous?.action === "auto-moved" || previous?.action === "approved";
    const previousCanBeTrusted = previous?.dryRun === false || (!previousWasRealMove && previous?.dryRun !== true);
    if (!options.force && previous?.fingerprint === conversation.fingerprint && previousCanBeTrusted) {
      processedFingerprints.add(conversation.fingerprint);
      const report: ProcessReport = {
        title: conversation.title,
        outcome: "already-processed"
      };
      if (previous.projectName) {
        report.projectName = previous.projectName;
      }
      return report;
    }

    const result = classifyConversation(conversation, settings);
    if (!result) {
      logger.info("No classification match", conversation);
      processedFingerprints.add(conversation.fingerprint);
      await saveDecision(conversation.id, {
        fingerprint: conversation.fingerprint,
        projectName: "",
        action: "uncategorized",
        decidedAt: Date.now(),
        dryRun: settings.dryRun
      });
      return {
        title: conversation.title,
        outcome: "uncategorized",
        conversationId: conversation.id,
        url: conversation.url,
        fingerprint: conversation.fingerprint,
        reviewCandidate: createReviewCandidate(conversation, null)
      };
    }

    logger.info("Classification result", result);
    if (result.confidence >= settings.autoMoveThreshold) {
      const moved = await maybeMove(conversation, result, result.projectName);
      processedFingerprints.add(conversation.fingerprint);
      return {
        title: conversation.title,
        outcome: moved ? "moved" : "failed",
        projectName: result.projectName,
        confidence: result.confidence,
        reason: result.reason,
        dryRun: settings.dryRun
      };
    }

    if (result.confidence >= settings.approvalThreshold) {
      const projects = discoverProjects(true).map((project) => project.name);
      const choice = await showApprovalCard(conversation, result, projects);
      if (choice.action === "skip") {
        await recordDecision(conversation, result, "skipped");
        if (choice.dontAskAgain) {
          settings.ignoredConversationIds = [...settings.ignoredConversationIds, conversation.id];
          await saveSettings(settings);
        }
        processedFingerprints.add(conversation.fingerprint);
        return {
          title: conversation.title,
          outcome: "skipped",
          projectName: result.projectName,
          confidence: result.confidence
        };
      } else {
        const moved = await maybeMove(conversation, result, choice.projectName, "approved");
        if (moved && !settings.dryRun) {
          await learnKeywordBoost(choice.projectName, result.matchedKeywords, choice.action === "move" ? 0.25 : 0.4);
        }
        processedFingerprints.add(conversation.fingerprint);
        return {
          title: conversation.title,
          outcome: moved ? "approved" : "failed",
          projectName: choice.projectName,
          confidence: result.confidence,
          reason: result.reason,
          dryRun: settings.dryRun
        };
      }
    }

    processedFingerprints.add(conversation.fingerprint);
    await recordDecision(conversation, result, "uncategorized");
    return {
      title: conversation.title,
      outcome: "uncategorized",
      projectName: result.projectName,
      confidence: result.confidence,
      conversationId: conversation.id,
      url: conversation.url,
      fingerprint: conversation.fingerprint,
      reviewCandidate: createReviewCandidate(conversation, result)
    };
  } catch (error) {
    logger.error("Classification pipeline failed", error);
    return { title: conversation.title, outcome: "failed" };
  }
}

async function handleClassification(): Promise<void> {
  if (processing || batchRunning || !settings.enabled) {
    return;
  }

  processing = true;
  try {
    await processCurrentConversation({ source: "auto" });
  } finally {
    processing = false;
  }
}

function updateStats(stats: BatchStats, outcome: ProcessOutcome): void {
  stats.processed += 1;
  if (outcome === "moved" || outcome === "approved") {
    stats.moved += 1;
  } else if (outcome === "skipped" || outcome === "already-processed" || outcome === "uncategorized") {
    stats.skipped += 1;
  } else if (outcome === "failed" || outcome === "not-ready") {
    stats.failed += 1;
  }
  if (outcome === "approved" || outcome === "skipped") {
    stats.ambiguous += 1;
  }
}

async function runBatch(ui: ReturnType<typeof mountBatchUi>): Promise<void> {
  if (batchRunning || !settings.enabled) {
    return;
  }

  ui.setStatus(settings.autoScrollSidebar ? "Loading sidebar chats" : "Reading visible sidebar chats");
  const conversations = await getSidebarConversations({ autoScroll: settings.autoScrollSidebar });
  await refreshProjectCatalog();
  const stats = createEmptyBatchStats(conversations.length);
  if (conversations.length === 0) {
    ui.setStatus("No visible sidebar chats found");
    return;
  }

  batchRunning = true;
  stopBatchRequested = false;
  const reports: ProcessReport[] = [];
  let stopped = false;
  let stopReason = "";
  let consecutiveFailures = 0;
  const MAX_CONSECUTIVE_FAILURES = 3;
  ui.setRunning(true);
  ui.clearResults();
  ui.setStatus("Starting batch", stats);

  try {
    for (const conversationLink of conversations) {
      if (stopBatchRequested) {
        stopped = true;
        ui.setStatus("Stopped", stats);
        break;
      }

      ui.setStatus(`Opening ${conversationLink.title}`, stats);
      // Resilience: after several failures in a row ChatGPT is probably
      // rate-limiting us or the UI changed, so stop instead of hammering it.
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        stopReason = `Stopped after ${MAX_CONSECUTIVE_FAILURES} failures in a row. Try again later.`;
        stopped = true;
        break;
      }
      if (consecutiveFailures > 0) {
        // Back off: 2s, 4s, 8s…
        await new Promise((resolve) => window.setTimeout(resolve, Math.min(10000, 1000 * 2 ** consecutiveFailures)));
      }

      const navigated = await navigateToConversation(conversationLink);
      if (!navigated) {
        updateStats(stats, "failed");
        consecutiveFailures += 1;
        ui.setStatus(`Could not open ${conversationLink.title}`, stats);
        continue;
      }

      const ready = await waitForReadyConversation(conversationLink.id);
      if (!ready) {
        updateStats(stats, "not-ready");
        consecutiveFailures += 1;
        ui.setStatus(`Chat was not ready: ${conversationLink.title}`, stats);
        continue;
      }

      ui.setStatus(`Classifying ${ready.title}`, stats);
      const report = await processCurrentConversation({ source: "batch" });
      reports.push(report);
      consecutiveFailures = report.outcome === "failed" ? consecutiveFailures + 1 : 0;
      updateStats(stats, report.outcome);
      ui.addResult(report);
      ui.setStatus(`Last result: ${report.outcome}`, stats);
      await new Promise((resolve) => window.setTimeout(resolve, 900));
    }
  } finally {
    stopped = stopped || stopBatchRequested;
    latestReviewSession = buildBatchReviewSession(reports);
    try {
      await saveLastReviewSession(latestReviewSession);
    } catch (error) {
      logger.error("Could not persist last review session", error);
    }
    batchRunning = false;
    stopBatchRequested = false;
    ui.setRunning(false);
    ui.setReviewEnabled(reports.length > 0);
    const wouldMove = reports.filter((r) => r.dryRun && (r.outcome === "moved" || r.outcome === "approved")).length;
    const dryRunNote = settings.dryRun && wouldMove > 0
      ? ` Dry run: ${wouldMove} chat${wouldMove === 1 ? "" : "s"} would move. Turn off Dry run in options to apply.`
      : "";
    ui.setStatus(`${stopReason || (stopped ? "Stopped" : "Batch complete")}${dryRunNote}`, stats);
  }
}

async function moveReviewCandidate(candidate: ReviewMoveCandidate, projectName: string): Promise<string> {
  const navigated = await navigateToConversation({
    id: candidate.conversationId,
    title: candidate.title,
    url: candidate.url
  });
  if (!navigated) {
    throw new Error("Could not open this chat.");
  }

  const conversation = await waitForReadyConversation(candidate.conversationId);
  if (!conversation) {
    throw new Error("Chat was not ready after navigation.");
  }

  const result: ClassificationResult = {
    projectName,
    confidence: candidate.confidence ?? settings.approvalThreshold,
    matchedKeywords: candidate.matchedKeywords,
    reason: candidate.reason,
    alternatives: candidate.alternatives.map((alternative) => ({
      projectName: alternative,
      confidence: 0,
      matchedKeywords: [],
      reason: "Review alternative"
    }))
  };
  const moved = await maybeMove(conversation, result, projectName, "approved");
  if (!moved) {
    throw new Error("Move failed. Check that the project exists or auto-create is enabled.");
  }
  if (!settings.dryRun && candidate.matchedKeywords.length > 0) {
    await learnKeywordBoost(projectName, candidate.matchedKeywords, 0.25);
  }
  return settings.dryRun ? `Dry run: would move to ${projectName}.` : `Moved to ${projectName}.`;
}

async function rejectReviewCandidate(candidate: ReviewMoveCandidate): Promise<string> {
  await saveDecision(candidate.conversationId, {
    fingerprint: candidate.fingerprint,
    projectName: candidate.suggestedProjectName,
    action: "rejected",
    decidedAt: Date.now(),
    dryRun: settings.dryRun
  });
  return "Rejected.";
}

async function approveProjectSuggestion(suggestion: ReviewNewProjectSuggestion): Promise<string> {
  const created = await createProject(suggestion.name, {
    dryRun: settings.dryRun,
    autoCreateProjects: settings.autoCreateProjects,
    useDirectMove: settings.useDirectMove
  });
  if (!created) {
    throw new Error("Could not create the project from the ChatGPT UI.");
  }

  if (!settings.rules[suggestion.name]) {
    const keywords = deriveKeywordsFromTitles(suggestion.sourceTitles);
    settings.rules[suggestion.name] = keywords.length > 0 ? keywords : [suggestion.name.toLowerCase()];
    await saveSettings(settings);
  }

  return settings.dryRun ? `Dry run: would create ${suggestion.name}.` : `Created ${suggestion.name}.`;
}

async function rejectProjectSuggestion(_suggestion: ReviewNewProjectSuggestion): Promise<string> {
  return "Rejected.";
}

async function boot(): Promise<void> {
  settings = await getSettings();
  setKnownProjectNames(await getProjectCatalog());
  try {
    await refreshProjectCatalog();
  } catch (error) {
    logger.error("Could not refresh project catalog", error);
  }
  latestReviewSession = (await getLastReviewSession()) ?? latestReviewSession;
  logger.setSettings(settings);
  const batchUi = mountBatchUi({
    initialPosition: await getBatchUiPosition(),
    onPositionChange(position) {
      void saveBatchUiPosition(position);
    }
  });
  batchUi.setAutoScrollEnabled(settings.autoScrollSidebar);
  batchUi.setReviewEnabled(
    latestReviewSession.moved.length > 0 ||
      latestReviewSession.uncategorized.length > 0 ||
      latestReviewSession.newProjects.length > 0
  );
  batchUi.onStart(() => {
    void runBatch(batchUi);
  });
  batchUi.onStop(() => {
    stopBatchRequested = true;
    batchUi.setStatus("Stopping after current chat");
  });
  batchUi.onReview(() => {
    showBatchReviewModal(latestReviewSession, {
      moveToProject: moveReviewCandidate,
      rejectMove: rejectReviewCandidate,
      approveProject: approveProjectSuggestion,
      rejectProject: rejectProjectSuggestion
    });
  });
  batchUi.onSelfTest(() => {
    if (batchRunning) {
      return;
    }
    batchUi.setStatus("Running self-test…");
    void runSelfTest().then((lines) => {
      batchUi.setStatus(lines.join("\n"));
      showToast(lines.join("\n"), 15000);
    });
  });
  batchUi.onToggleAutoScroll(() => {
    settings = {
      ...settings,
      autoScrollSidebar: !settings.autoScrollSidebar
    };
    batchUi.setAutoScrollEnabled(settings.autoScrollSidebar);
    void saveSettings(settings);
  });
  observer = new ConversationObserver(settings.inactivityDebounceMs, () => {
    void handleClassification();
  });
  observer.start();
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === "local" && changes["organizer.settings"]) {
      settings = await getSettings();
      logger.setSettings(settings);
      observer?.stop();
      observer = new ConversationObserver(settings.inactivityDebounceMs, () => {
        void handleClassification();
      });
      observer.start();
    }
  });
  logger.info("ChatGPT Project Organizer started");
}

void boot();

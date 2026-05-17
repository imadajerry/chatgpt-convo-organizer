import type { BatchReviewSession, ReviewMoveCandidate, ReviewNewProjectSuggestion } from "./types";

const ROOT_ID = "chatgpt-project-organizer-review";

export interface ReviewModalActions {
  moveToProject(candidate: ReviewMoveCandidate, projectName: string): Promise<string>;
  rejectMove(candidate: ReviewMoveCandidate): Promise<string>;
  approveProject(suggestion: ReviewNewProjectSuggestion): Promise<string>;
  rejectProject(suggestion: ReviewNewProjectSuggestion): Promise<string>;
}

function removeExisting(): void {
  document.getElementById(ROOT_ID)?.remove();
}

function makeButton(label: string, variant: "primary" | "secondary" | "danger" = "secondary"): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.style.border = "0";
  button.style.borderRadius = "6px";
  button.style.padding = "8px 10px";
  button.style.fontWeight = "650";
  button.style.cursor = "pointer";
  button.style.background = variant === "primary" ? "#0f766e" : variant === "danger" ? "#b91c1c" : "rgba(127,127,127,0.18)";
  button.style.color = variant === "primary" || variant === "danger" ? "#fff" : "inherit";
  return button;
}

function makeSection(titleText: string): HTMLElement {
  const section = document.createElement("section");
  section.style.display = "grid";
  section.style.gap = "8px";

  const title = document.createElement("h3");
  title.textContent = titleText;
  title.style.font = "700 14px Inter, ui-sans-serif, system-ui, sans-serif";
  title.style.margin = "0";

  section.append(title);
  return section;
}

function makeEmpty(message: string): HTMLElement {
  const empty = document.createElement("div");
  empty.textContent = message;
  empty.style.opacity = "0.68";
  empty.style.padding = "8px";
  empty.style.borderRadius = "6px";
  empty.style.background = "rgba(127,127,127,0.1)";
  return empty;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

async function runAction(buttons: HTMLButtonElement[], status: HTMLElement, action: () => Promise<string>): Promise<void> {
  buttons.forEach((button) => {
    button.disabled = true;
  });
  status.textContent = "Working...";
  try {
    status.textContent = await action();
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Action failed";
    buttons.forEach((button) => {
      button.disabled = false;
    });
  }
}

function appendMoved(section: HTMLElement, session: BatchReviewSession): void {
  const moved = session.moved.filter((result) => result.outcome === "moved" || result.outcome === "approved");
  if (moved.length === 0) {
    section.append(makeEmpty("No successful moves in this batch."));
    return;
  }

  for (const result of moved) {
    const row = document.createElement("div");
    row.style.display = "grid";
    row.style.gap = "2px";
    row.style.padding = "8px";
    row.style.borderRadius = "6px";
    row.style.background = "rgba(15,118,110,0.12)";

    const title = document.createElement("div");
    title.textContent = result.title;
    title.style.fontWeight = "650";

    const detail = document.createElement("div");
    detail.style.opacity = "0.76";
    detail.textContent = [
      result.projectName ? `Moved to ${result.projectName}` : "Moved",
      typeof result.confidence === "number" ? `${Math.round(result.confidence * 100)}%` : ""
    ].filter(Boolean).join(" ");

    row.append(title, detail);
    section.append(row);
  }
}

function appendUncategorized(section: HTMLElement, session: BatchReviewSession, actions: ReviewModalActions): void {
  if (session.uncategorized.length === 0) {
    section.append(makeEmpty("No uncategorized chats need review."));
    return;
  }

  for (const candidate of session.uncategorized) {
    const card = document.createElement("article");
    card.style.display = "grid";
    card.style.gap = "8px";
    card.style.padding = "10px";
    card.style.border = "1px solid rgba(127,127,127,0.18)";
    card.style.borderRadius = "8px";
    card.style.background = "rgba(127,127,127,0.08)";

    const title = document.createElement("div");
    title.textContent = candidate.title;
    title.style.fontWeight = "700";

    const reason = document.createElement("div");
    reason.style.opacity = "0.74";
    reason.textContent = candidate.confidence
      ? `${candidate.reason}, suggested ${candidate.suggestedProjectName} at ${Math.round(candidate.confidence * 100)}%`
      : candidate.reason;

    const select = document.createElement("select");
    select.style.width = "100%";
    select.style.padding = "8px";
    select.style.borderRadius = "6px";
    select.style.border = "1px solid rgba(148,163,184,0.55)";
    select.style.background = "#111827";
    select.style.color = "#f9fafb";
    select.style.colorScheme = "dark";

    for (const projectName of unique([candidate.suggestedProjectName, ...candidate.alternatives, ...candidate.existingProjects])) {
      const option = document.createElement("option");
      option.value = projectName;
      option.textContent = projectName;
      option.style.background = "#111827";
      option.style.color = "#f9fafb";
      select.append(option);
    }

    const status = document.createElement("div");
    status.style.minHeight = "16px";
    status.style.opacity = "0.76";

    const actionRow = document.createElement("div");
    actionRow.style.display = "flex";
    actionRow.style.justifyContent = "flex-end";
    actionRow.style.gap = "8px";

    const deny = makeButton("Deny");
    const accept = makeButton("Accept move", "primary");
    const buttons = [deny, accept];

    deny.addEventListener("click", () => {
      void runAction(buttons, status, () => actions.rejectMove(candidate));
    });
    accept.addEventListener("click", () => {
      void runAction(buttons, status, () => actions.moveToProject(candidate, select.value));
    });

    actionRow.append(deny, accept);
    card.append(title, reason, select, status, actionRow);
    section.append(card);
  }
}

function appendNewProjects(section: HTMLElement, session: BatchReviewSession, actions: ReviewModalActions): void {
  if (session.newProjects.length === 0) {
    section.append(makeEmpty("No new project names suggested."));
    return;
  }

  for (const suggestion of session.newProjects) {
    const card = document.createElement("article");
    card.style.display = "grid";
    card.style.gap = "6px";
    card.style.padding = "10px";
    card.style.border = "1px solid rgba(127,127,127,0.18)";
    card.style.borderRadius = "8px";
    card.style.background = "rgba(127,127,127,0.08)";

    const title = document.createElement("div");
    title.textContent = suggestion.name;
    title.style.fontWeight = "700";

    const reason = document.createElement("div");
    reason.textContent = suggestion.reason;
    reason.style.opacity = "0.74";

    const sources = document.createElement("div");
    sources.textContent = suggestion.sourceTitles.slice(0, 3).join(", ");
    sources.style.opacity = "0.68";

    const status = document.createElement("div");
    status.style.minHeight = "16px";
    status.style.opacity = "0.76";

    const actionRow = document.createElement("div");
    actionRow.style.display = "flex";
    actionRow.style.justifyContent = "flex-end";
    actionRow.style.gap = "8px";

    const reject = makeButton("Reject");
    const approve = makeButton("Approve", "primary");
    const buttons = [reject, approve];

    reject.addEventListener("click", () => {
      void runAction(buttons, status, () => actions.rejectProject(suggestion));
    });
    approve.addEventListener("click", () => {
      void runAction(buttons, status, () => actions.approveProject(suggestion));
    });

    actionRow.append(reject, approve);
    card.append(title, reason, sources, status, actionRow);
    section.append(card);
  }
}

export function showBatchReviewModal(session: BatchReviewSession, actions: ReviewModalActions): void {
  removeExisting();

  const overlay = document.createElement("div");
  overlay.id = ROOT_ID;
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "2147483647";
  overlay.style.display = "grid";
  overlay.style.placeItems = "center";
  overlay.style.padding = "18px";
  overlay.style.background = "rgba(0,0,0,0.46)";

  const modal = document.createElement("section");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-label", "Review project organization");
  modal.style.width = "min(760px, calc(100vw - 36px))";
  modal.style.maxHeight = "min(760px, calc(100vh - 36px))";
  modal.style.overflow = "auto";
  modal.style.boxSizing = "border-box";
  modal.style.display = "grid";
  modal.style.gap = "14px";
  modal.style.padding = "16px";
  modal.style.border = "1px solid rgba(127,127,127,0.28)";
  modal.style.borderRadius = "10px";
  modal.style.background = "Canvas";
  modal.style.color = "CanvasText";
  modal.style.boxShadow = "0 22px 60px rgba(0,0,0,0.34)";
  modal.style.font = "13px Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

  const header = document.createElement("div");
  header.style.display = "flex";
  header.style.alignItems = "center";
  header.style.justifyContent = "space-between";
  header.style.gap = "12px";

  const title = document.createElement("h2");
  title.textContent = "Review Project Organizer";
  title.style.font = "700 18px Inter, ui-sans-serif, system-ui, sans-serif";
  title.style.margin = "0";

  const close = makeButton("Close");
  close.addEventListener("click", removeExisting);
  header.append(title, close);

  const movedSection = makeSection("Moved successes");
  appendMoved(movedSection, session);

  const uncategorizedSection = makeSection("Uncategorized decisions");
  appendUncategorized(uncategorizedSection, session, actions);

  const newProjectSection = makeSection("Suggested new projects");
  appendNewProjects(newProjectSection, session, actions);

  modal.append(header, movedSection, uncategorizedSection, newProjectSection);
  overlay.append(modal);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) {
      removeExisting();
    }
  });
  document.documentElement.append(overlay);
}

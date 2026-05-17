import type { ClassificationResult, ConversationSnapshot } from "./types";

export type ApprovalChoice =
  | { action: "move"; projectName: string }
  | { action: "choose"; projectName: string }
  | { action: "skip"; dontAskAgain: boolean };

const ROOT_ID = "chatgpt-project-organizer-approval";

function removeExisting(): void {
  document.getElementById(ROOT_ID)?.remove();
}

function makeButton(label: string, variant: "primary" | "secondary" = "secondary"): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.style.border = "0";
  button.style.borderRadius = "6px";
  button.style.padding = "8px 10px";
  button.style.fontWeight = "650";
  button.style.cursor = "pointer";
  button.style.background = variant === "primary" ? "#0f766e" : "rgba(127,127,127,0.18)";
  button.style.color = variant === "primary" ? "#fff" : "inherit";
  return button;
}

export function showApprovalCard(
  conversation: ConversationSnapshot,
  result: ClassificationResult,
  projects: string[]
): Promise<ApprovalChoice> {
  removeExisting();

  return new Promise((resolve) => {
    const root = document.createElement("section");
    root.id = ROOT_ID;
    root.setAttribute("aria-label", "Suggested ChatGPT project");
    root.style.position = "fixed";
    root.style.right = "18px";
    root.style.bottom = "18px";
    root.style.zIndex = "2147483647";
    root.style.width = "min(360px, calc(100vw - 36px))";
    root.style.boxSizing = "border-box";
    root.style.padding = "14px";
    root.style.border = "1px solid rgba(127,127,127,0.28)";
    root.style.borderRadius = "8px";
    root.style.background = "Canvas";
    root.style.color = "CanvasText";
    root.style.boxShadow = "0 16px 44px rgba(0,0,0,0.22)";
    root.style.font = "13px Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

    const title = document.createElement("div");
    title.style.fontWeight = "700";
    title.style.marginBottom = "8px";
    title.textContent = "Suggested Project";

    const suggestion = document.createElement("div");
    suggestion.textContent = `${result.projectName} (${Math.round(result.confidence * 100)}%)`;

    const reason = document.createElement("div");
    reason.style.opacity = "0.74";
    reason.style.marginTop = "4px";
    reason.textContent = result.matchedKeywords.length > 0 ? `Matched: ${result.matchedKeywords.join(", ")}` : result.reason;

    const alternative = document.createElement("div");
    alternative.style.opacity = "0.74";
    alternative.style.marginTop = "8px";
    const alt = result.alternatives[0];
    alternative.textContent = alt ? `Alternative: ${alt.projectName} (${Math.round(alt.confidence * 100)}%)` : `Chat: ${conversation.title}`;

    const select = document.createElement("select");
    select.style.width = "100%";
    select.style.marginTop = "10px";
    select.style.padding = "7px";
    select.style.borderRadius = "6px";
    select.style.border = "1px solid rgba(148,163,184,0.55)";
    select.style.background = "#111827";
    select.style.color = "#f9fafb";
    select.style.colorScheme = "dark";
    for (const project of [result.projectName, ...projects.filter((project) => project !== result.projectName)]) {
      const option = document.createElement("option");
      option.value = project;
      option.textContent = project;
      option.style.background = "#111827";
      option.style.color = "#f9fafb";
      select.append(option);
    }

    const dontAsk = document.createElement("label");
    dontAsk.style.display = "flex";
    dontAsk.style.alignItems = "center";
    dontAsk.style.gap = "8px";
    dontAsk.style.marginTop = "10px";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    dontAsk.append(checkbox, "Don't ask again for this chat");

    const actions = document.createElement("div");
    actions.style.display = "flex";
    actions.style.justifyContent = "flex-end";
    actions.style.gap = "8px";
    actions.style.marginTop = "12px";

    const skip = makeButton("Skip");
    const choose = makeButton("Choose");
    const move = makeButton("Move", "primary");

    const finish = (choice: ApprovalChoice): void => {
      removeExisting();
      resolve(choice);
    };

    skip.addEventListener("click", () => finish({ action: "skip", dontAskAgain: checkbox.checked }));
    choose.addEventListener("click", () => finish({ action: "choose", projectName: select.value }));
    move.addEventListener("click", () => finish({ action: "move", projectName: result.projectName }));

    actions.append(skip, choose, move);
    root.append(title, suggestion, reason, alternative, select, dontAsk, actions);
    document.documentElement.append(root);
  });
}

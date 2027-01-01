import type { BatchResult, BatchStats, BatchUiPosition } from "./types";

const ROOT_ID = "chatgpt-project-organizer-batch";

export interface BatchUi {
  setRunning(running: boolean): void;
  setStatus(message: string, stats?: BatchStats): void;
  setReviewEnabled(enabled: boolean): void;
  addResult(result: BatchResult): void;
  clearResults(): void;
  onStart(callback: () => void): void;
  onStop(callback: () => void): void;
  onReview(callback: () => void): void;
  onSelfTest(callback: () => void): void;
  onToggleAutoScroll(callback: () => void): void;
  setAutoScrollEnabled(enabled: boolean): void;
}

export interface BatchUiOptions {
  initialPosition?: BatchUiPosition | null;
  onPositionChange?: (position: BatchUiPosition) => void;
}

function makeButton(label: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.style.border = "0";
  button.style.borderRadius = "6px";
  button.style.padding = "8px 10px";
  button.style.fontWeight = "650";
  button.style.cursor = "pointer";
  return button;
}

export function mountBatchUi(options: BatchUiOptions = {}): BatchUi {
  document.getElementById(ROOT_ID)?.remove();
  let canReview = false;
  let minimized = false;
  let currentState: "running" | "stopped" | "stand-by" = "stand-by";
  let dragStart: { pointerId: number; offsetX: number; offsetY: number } | null = null;

  const root = document.createElement("section");
  root.id = ROOT_ID;
  root.setAttribute("aria-label", "ChatGPT Project Organizer batch controls");
  root.style.position = "fixed";
  root.style.left = "18px";
  root.style.bottom = "18px";
  root.style.zIndex = "2147483646";
  root.style.display = "grid";
  root.style.gap = "8px";
  root.style.width = "min(320px, calc(100vw - 36px))";
  root.style.boxSizing = "border-box";
  root.style.padding = "12px";
  root.style.border = "1px solid rgba(127,127,127,0.24)";
  root.style.borderRadius = "8px";
  root.style.background = "Canvas";
  root.style.color = "CanvasText";
  root.style.boxShadow = "0 12px 34px rgba(0,0,0,0.18)";
  root.style.font = "12px Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif";

  const header = document.createElement("div");
  header.style.display = "flex";
  header.style.alignItems = "center";
  header.style.justifyContent = "space-between";
  header.style.gap = "8px";

  const dragHandle = document.createElement("div");
  dragHandle.textContent = "::";
  dragHandle.title = "Move";
  dragHandle.style.display = "none";
  dragHandle.style.flex = "0 0 auto";
  dragHandle.style.width = "16px";
  dragHandle.style.fontWeight = "800";
  dragHandle.style.lineHeight = "1";
  dragHandle.style.opacity = "0.72";
  dragHandle.style.cursor = "grab";
  dragHandle.style.userSelect = "none";
  dragHandle.style.touchAction = "none";

  const titleWrap = document.createElement("div");
  titleWrap.style.display = "grid";
  titleWrap.style.gap = "2px";
  titleWrap.style.minWidth = "0";

  const title = document.createElement("div");
  title.textContent = "Project Organizer";
  title.style.fontWeight = "700";

  const state = document.createElement("div");
  state.textContent = "Stand-by";
  state.style.fontSize = "11px";
  state.style.opacity = "0.72";

  const minimize = makeButton("Minimize");
  minimize.style.background = "rgba(127,127,127,0.18)";
  minimize.style.color = "inherit";
  minimize.style.padding = "6px 8px";

  titleWrap.append(title, state);
  header.append(dragHandle, titleWrap, minimize);

  const status = document.createElement("div");
  status.textContent = "Ready";
  status.style.opacity = "0.76";
  status.style.lineHeight = "1.35";

  const actions = document.createElement("div");
  actions.style.display = "flex";
  actions.style.gap = "8px";
  actions.style.flexWrap = "wrap";

  const results = document.createElement("div");
  results.style.display = "grid";
  results.style.gap = "6px";
  results.style.maxHeight = "220px";
  results.style.overflow = "auto";
  results.style.paddingRight = "2px";

  const start = makeButton("Organize visible chats");
  start.style.background = "#0f766e";
  start.style.color = "#fff";

  const stop = makeButton("Stop");
  stop.style.background = "rgba(127,127,127,0.18)";
  stop.style.color = "inherit";
  stop.disabled = true;
  stop.style.display = "none";

  const review = makeButton("Review");
  review.style.background = "#2563eb";
  review.style.color = "#fff";
  review.disabled = true;

  const autoScroll = makeButton("Auto-scroll off");
  autoScroll.style.background = "rgba(127,127,127,0.18)";
  autoScroll.style.color = "inherit";

  const selfTest = makeButton("Self-test");
  selfTest.title = "Check that the menu automation still works on this version of ChatGPT (moves nothing)";
  selfTest.style.background = "rgba(127,127,127,0.18)";
  selfTest.style.color = "inherit";

  actions.append(start, stop, review, autoScroll, selfTest);
  root.append(header, status, results, actions);
  document.documentElement.append(root);

  function clampPosition(position: BatchUiPosition): BatchUiPosition {
    const rect = root.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width - 8);
    const maxTop = Math.max(0, window.innerHeight - rect.height - 8);
    return {
      left: Math.min(Math.max(8, position.left), maxLeft),
      top: Math.min(Math.max(8, position.top), maxTop)
    };
  }

  function applyPosition(position: BatchUiPosition, persist: boolean): void {
    const clamped = clampPosition(position);
    root.style.left = `${clamped.left}px`;
    root.style.top = `${clamped.top}px`;
    root.style.bottom = "auto";
    if (persist) {
      options.onPositionChange?.(clamped);
    }
  }

  if (options.initialPosition) {
    window.setTimeout(() => applyPosition(options.initialPosition!, false), 0);
  }

  function setState(nextState: typeof currentState): void {
    currentState = nextState;
    state.textContent = currentState === "stand-by" ? "Stand-by" : currentState.charAt(0).toUpperCase() + currentState.slice(1);
  }

  function updateMinimized(): void {
    status.style.display = minimized ? "none" : "block";
    results.style.display = minimized ? "none" : "grid";
    actions.style.display = minimized ? "none" : "flex";
    root.style.width = minimized ? "min(220px, calc(100vw - 36px))" : "min(320px, calc(100vw - 36px))";
    dragHandle.style.display = minimized ? "block" : "none";
    minimize.textContent = minimized ? "Expand" : "Minimize";
    root.setAttribute("aria-expanded", minimized ? "false" : "true");
    applyPosition({ left: root.getBoundingClientRect().left, top: root.getBoundingClientRect().top }, false);
  }

  minimize.addEventListener("click", () => {
    minimized = !minimized;
    updateMinimized();
  });

  dragHandle.addEventListener("pointerdown", (event) => {
    if (!minimized) {
      return;
    }
    const rect = root.getBoundingClientRect();
    dragStart = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    dragHandle.setPointerCapture(event.pointerId);
    dragHandle.style.cursor = "grabbing";
    event.preventDefault();
  });

  dragHandle.addEventListener("pointermove", (event) => {
    if (!dragStart || dragStart.pointerId !== event.pointerId) {
      return;
    }
    applyPosition({ left: event.clientX - dragStart.offsetX, top: event.clientY - dragStart.offsetY }, false);
  });

  const finishDrag = (event: PointerEvent): void => {
    if (!dragStart || dragStart.pointerId !== event.pointerId) {
      return;
    }
    dragStart = null;
    dragHandle.style.cursor = "grab";
    applyPosition({ left: root.getBoundingClientRect().left, top: root.getBoundingClientRect().top }, true);
  };

  dragHandle.addEventListener("pointerup", finishDrag);
  dragHandle.addEventListener("pointercancel", finishDrag);
  window.addEventListener("resize", () => {
    applyPosition({ left: root.getBoundingClientRect().left, top: root.getBoundingClientRect().top }, false);
  });

  return {
    setRunning(running) {
      setState(running ? "running" : "stand-by");
      start.disabled = running;
      start.style.display = running ? "none" : "";
      stop.disabled = !running;
      stop.style.display = running ? "" : "none";
      review.disabled = running || !canReview;
      review.style.display = running ? "none" : "";
      autoScroll.disabled = running;
      root.style.opacity = running ? "1" : "0.92";
    },
    setStatus(message, stats) {
      if (message === "Stopped") {
        setState("stopped");
      } else if (message === "Batch complete" || message === "Ready" || message.startsWith("No visible")) {
        setState("stand-by");
      }
      const summary = stats
        ? `\n${stats.processed}/${stats.total} processed, ${stats.moved} moved, ${stats.ambiguous} asked, ${stats.skipped} skipped, ${stats.failed} failed`
        : "";
      status.textContent = `${message}${summary}`;
    },
    addResult(result) {
      const row = document.createElement("div");
      row.style.display = "grid";
      row.style.gap = "2px";
      row.style.padding = "7px";
      row.style.borderRadius = "6px";
      row.style.background = "rgba(127,127,127,0.14)";

      const heading = document.createElement("div");
      heading.textContent = result.title;
      heading.title = result.title;
      heading.style.fontWeight = "650";
      heading.style.whiteSpace = "nowrap";
      heading.style.overflow = "hidden";
      heading.style.textOverflow = "ellipsis";

      const detail = document.createElement("div");
      detail.style.opacity = "0.78";
      const outcomeLabel = result.dryRun && (result.outcome === "moved" || result.outcome === "approved")
        ? "would move"
        : result.outcome;
      detail.textContent = [
        outcomeLabel,
        result.projectName ? `-> ${result.projectName}` : "",
        typeof result.confidence === "number" ? `${Math.round(result.confidence * 100)}%` : ""
      ].filter(Boolean).join(" ");

      row.append(heading, detail);
      if (result.reason) {
        const why = document.createElement("div");
        why.textContent = result.reason;
        why.title = result.reason;
        why.style.opacity = "0.6";
        why.style.fontSize = "11px";
        why.style.whiteSpace = "nowrap";
        why.style.overflow = "hidden";
        why.style.textOverflow = "ellipsis";
        row.append(why);
      }
      results.prepend(row);

      while (results.children.length > 12) {
        results.lastElementChild?.remove();
      }
    },
    clearResults() {
      results.replaceChildren();
      canReview = false;
      review.disabled = true;
    },
    setReviewEnabled(enabled) {
      canReview = enabled;
      review.disabled = !enabled;
    },
    onStart(callback) {
      start.addEventListener("click", callback);
    },
    onStop(callback) {
      stop.addEventListener("click", callback);
    },
    onReview(callback) {
      review.addEventListener("click", callback);
    },
    onSelfTest(callback) {
      selfTest.addEventListener("click", callback);
    },
    onToggleAutoScroll(callback) {
      autoScroll.addEventListener("click", callback);
    },
    setAutoScrollEnabled(enabled) {
      autoScroll.textContent = enabled ? "Auto-scroll on" : "Auto-scroll off";
      autoScroll.style.background = enabled ? "#7c3aed" : "rgba(127,127,127,0.18)";
      autoScroll.style.color = enabled ? "#fff" : "inherit";
    }
  };
}

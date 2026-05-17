import type { ConversationSnapshot } from "./types";

function stableHash(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 33) ^ value.charCodeAt(index);
  }
  return (hash >>> 0).toString(36);
}

function getConversationId(): string {
  const match = location.pathname.match(/\/c\/([^/?#]+)/);
  if (match?.[1]) {
    return match[1];
  }
  return `local-${stableHash(location.href)}`;
}

function isConversationPage(): boolean {
  return /^\/c\/[^/?#]+/.test(location.pathname);
}

function collectMessages(): string[] {
  const roleMessages = [...document.querySelectorAll<HTMLElement>("[data-message-author-role]")];
  if (roleMessages.length > 0) {
    return roleMessages
      .map((node) => node.innerText.trim())
      .filter(Boolean);
  }

  return [...document.querySelectorAll<HTMLElement>("main article, main [class*='markdown'], main p")]
    .map((node) => node.innerText.trim())
    .filter((text) => text.length > 20);
}

function getTitle(messages: string[]): string {
  const documentTitle = document.title.replace(/\s*[-|]\s*ChatGPT\s*$/i, "").trim();
  const sidebarActive = document.querySelector<HTMLElement>("nav a[aria-current='page'], aside a[aria-current='page']");
  return sidebarActive?.innerText.trim() || documentTitle || messages[0]?.slice(0, 80) || "Untitled chat";
}

export function getConversationSnapshot(): ConversationSnapshot | null {
  if (!location.hostname.endsWith("chatgpt.com")) {
    return null;
  }
  if (!isConversationPage()) {
    return null;
  }

  const messages = collectMessages();
  const title = getTitle(messages);
  const text = messages.join("\n\n").slice(0, 12000);
  const id = getConversationId();
  const fingerprint = stableHash(`${id}\n${title}\n${text}`);

  return {
    id,
    url: location.href,
    title,
    messages,
    text,
    messageCount: messages.length,
    fingerprint
  };
}

export class ConversationObserver {
  private observer?: MutationObserver;
  private timer?: number;
  private lastUrl = location.href;

  constructor(
    private readonly debounceMs: number,
    private readonly onStableConversation: () => void
  ) {}

  start(): void {
    this.stop();
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      characterData: true
    });
    window.addEventListener("popstate", this.handleNavigation);
    window.addEventListener("hashchange", this.handleNavigation);
    this.patchHistory();
    this.schedule();
  }

  stop(): void {
    this.observer?.disconnect();
    if (this.timer) {
      window.clearTimeout(this.timer);
    }
  }

  private readonly handleNavigation = (): void => {
    if (this.lastUrl !== location.href) {
      this.lastUrl = location.href;
      this.schedule();
    }
  };

  private patchHistory(): void {
    const emit = () => window.dispatchEvent(new Event("popstate"));
    for (const key of ["pushState", "replaceState"] as const) {
      const original = history[key];
      if ((original as unknown as { __organizerPatched?: boolean }).__organizerPatched) {
        continue;
      }
      const patched = function patchedHistory(this: History, ...args: Parameters<History[typeof key]>) {
        const result = original.apply(this, args);
        emit();
        return result;
      };
      (patched as unknown as { __organizerPatched?: boolean }).__organizerPatched = true;
      history[key] = patched as History[typeof key];
    }
  }

  private schedule(): void {
    if (this.timer) {
      window.clearTimeout(this.timer);
    }
    this.timer = window.setTimeout(this.onStableConversation, this.debounceMs);
  }
}

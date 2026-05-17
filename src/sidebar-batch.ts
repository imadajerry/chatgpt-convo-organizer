import { clickElement, waitFor } from "./dom-utils";
import type { BatchStats, SidebarConversationLink } from "./types";

export function getVisibleSidebarConversations(): SidebarConversationLink[] {
  const links = [...document.querySelectorAll<HTMLAnchorElement>("nav a[href*='/c/'], aside a[href*='/c/']")];
  const conversations = new Map<string, SidebarConversationLink>();

  for (const link of links) {
    const url = new URL(link.href, location.origin);
    const match = url.pathname.match(/\/c\/([^/?#]+)/);
    const id = match?.[1];
    const title = link.innerText.trim();
    if (!id || !title || title.length > 140) {
      continue;
    }
    conversations.set(id, { id, title, url: url.toString() });
  }

  return [...conversations.values()];
}

function findSidebarScrollContainer(): HTMLElement | null {
  const sidebar = document.querySelector<HTMLElement>("aside, nav");
  if (!sidebar) {
    return null;
  }

  const candidates = [sidebar, ...sidebar.querySelectorAll<HTMLElement>("*")];
  return candidates.find((element) => element.scrollHeight > element.clientHeight + 40) ?? null;
}

function addVisibleConversations(conversations: Map<string, SidebarConversationLink>): void {
  for (const conversation of getVisibleSidebarConversations()) {
    conversations.set(conversation.id, conversation);
  }
}

export async function getSidebarConversations(options: { autoScroll: boolean }): Promise<SidebarConversationLink[]> {
  if (!options.autoScroll) {
    return getVisibleSidebarConversations();
  }

  const conversations = new Map<string, SidebarConversationLink>();
  const scrollContainer = findSidebarScrollContainer();
  if (!scrollContainer) {
    return getVisibleSidebarConversations();
  }

  const originalScrollTop = scrollContainer.scrollTop;
  let stableRounds = 0;
  let previousCount = 0;

  scrollContainer.scrollTop = 0;
  await new Promise((resolve) => window.setTimeout(resolve, 400));

  for (let round = 0; round < 40 && stableRounds < 4; round += 1) {
    addVisibleConversations(conversations);
    const beforeScrollTop = scrollContainer.scrollTop;
    scrollContainer.scrollTop = Math.min(
      scrollContainer.scrollHeight,
      scrollContainer.scrollTop + Math.max(240, Math.floor(scrollContainer.clientHeight * 0.85))
    );
    await new Promise((resolve) => window.setTimeout(resolve, 450));

    const countChanged = conversations.size > previousCount;
    const scrollChanged = scrollContainer.scrollTop !== beforeScrollTop;
    stableRounds = countChanged || scrollChanged ? 0 : stableRounds + 1;
    previousCount = conversations.size;
  }

  addVisibleConversations(conversations);
  scrollContainer.scrollTop = originalScrollTop;
  return [...conversations.values()];
}

export async function navigateToConversation(target: SidebarConversationLink): Promise<boolean> {
  const currentId = location.pathname.match(/\/c\/([^/?#]+)/)?.[1];
  if (currentId === target.id) {
    return true;
  }

  const link = [...document.querySelectorAll<HTMLAnchorElement>("nav a[href*='/c/'], aside a[href*='/c/']")]
    .find((candidate) => candidate.href.includes(`/c/${target.id}`));

  if (link) {
    clickElement(link);
  } else {
    history.pushState(null, "", target.url);
    window.dispatchEvent(new Event("popstate"));
  }

  const loaded = await waitFor(() => {
    const id = location.pathname.match(/\/c\/([^/?#]+)/)?.[1];
    return id === target.id ? true : null;
  }, 8000);

  return Boolean(loaded);
}

export function createEmptyBatchStats(total: number): BatchStats {
  return {
    total,
    processed: 0,
    moved: 0,
    skipped: 0,
    ambiguous: 0,
    failed: 0
  };
}

import { clickElement, findClickableByText, findClickableInContainer, isSubmenuTrigger, normalizeText, openRadixSubmenu, setNativeValue, waitFor, hoverElement, keyboardSelectElement } from "./dom-utils";
import { findExistingProject, discoverProjects } from "./project-manager";
import { logger } from "./logger";
import { showToast } from "./toast";
import { conversationIdFromPath, moveConversationDirect } from "./direct-move";

// After ChatGPT answers 429 we stop sending requests for a while.
let rateLimitedUntil = 0;
// After a non-429 rejection (e.g. 403) stop trying the direct request this page load.
let directUnavailable = false;

export interface AutomationOptions {
  dryRun: boolean;
  autoCreateProjects: boolean;
  useDirectMove?: boolean;
}

async function selectMenuItem(labels: string[], timeoutMs = 4500, inMenu = false): Promise<HTMLElement | null> {
  let item = await waitFor(() => findClickableByText(labels, inMenu), timeoutMs);
  if (!item) {
    return null;
  }
  // React re-renders heavily; re-query if the node went stale.
  if (!item.isConnected) {
    item = await waitFor(() => findClickableByText(labels, inMenu), 1500);
    if (!item) {
      return null;
    }
  }

  if (isSubmenuTrigger(item)) {
    // Use the multi-strategy submenu opener that tries React props,
    // hover, keyboard, and click approaches in sequence.
    const opened = await openRadixSubmenu(item);
    if (!opened) {
      logger.warn("All submenu-open strategies failed for:", item.textContent?.trim());
    }
  } else {
    keyboardSelectElement(item);
  }
  return item;
}
async function openCurrentConversationMenu(): Promise<boolean> {
  // Step 1: Get the conversation ID from the current URL.
  const conversationId = location.pathname.match(/\/c\/([^/?#]+)/)?.[1];

  if (conversationId) {
    // ChatGPT puts `data-conversation-options-trigger="{id}"` on the "⋯" button.
    // This is the most precise selector — it targets exactly the right button.
    const optionsButton = document.querySelector<HTMLElement>(
      `button[data-conversation-options-trigger="${conversationId}"]`
    );
    if (optionsButton) {
      clickElement(optionsButton);
      return true;
    }
  }

  // Step 2: Fallback — find the conversation link with `data-active` attribute
  // (this is how ChatGPT marks the currently viewed conversation in the sidebar).
  const activeLink =
    document.querySelector<HTMLElement>("nav a[data-active], aside a[data-active]") ??
    (conversationId
      ? [...document.querySelectorAll<HTMLAnchorElement>("nav a[href*='/c/'], aside a[href*='/c/']")]
          .find((link) => link.href.includes(`/c/${conversationId}`)) ?? null
      : null) ??
    document.querySelector<HTMLElement>("nav a[aria-current='page'], aside a[aria-current='page']");

  if (!activeLink) {
    logger.warn("Could not locate the active conversation link in the sidebar");
    return false;
  }

  // Look for the options button inside the same <li> as the active link.
  const row = activeLink.closest<HTMLElement>("li");
  if (row) {
    const optionsButton = row.querySelector<HTMLElement>(
      "button[data-conversation-options-trigger], button[data-trailing-button]"
    );
    if (optionsButton) {
      clickElement(optionsButton);
      return true;
    }
  }

  // Step 3: Hover to reveal hidden "⋯" buttons, then re-check.
  activeLink.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true, pointerType: "mouse" }));
  activeLink.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
  activeLink.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  await new Promise((resolve) => window.setTimeout(resolve, 400));

  if (row) {
    const revealedButton = row.querySelector<HTMLElement>(
      "button[data-conversation-options-trigger], button[data-trailing-button]"
    );
    if (revealedButton) {
      clickElement(revealedButton);
      return true;
    }
  }

  logger.warn("Could not open current conversation menu");
  return false;
}

export async function createProject(projectName: string, options: AutomationOptions): Promise<boolean> {
  if (options.dryRun) {
    logger.info(`Dry run: would create project ${projectName}`);
    return true;
  }

  const newProject = findClickableByText(["new project", "create project"]);
  if (!newProject) {
    logger.warn("Could not find New Project control");
    return false;
  }

  clickElement(newProject);
  const input = await waitFor(
    () => document.querySelector<HTMLInputElement>("input[name='name'], input[placeholder*='Project' i], input[type='text']"),
    5000
  );
  if (!input) {
    logger.warn("Could not find project name input");
    return false;
  }

  input.focus();
  setNativeValue(input, projectName);
  const saveButton = await waitFor(() => findClickableByText(["create", "save", "done"]), 3500);
  if (!saveButton) {
    logger.warn("Could not find project save button");
    return false;
  }
  clickElement(saveButton);

  const created = await waitFor(() => findExistingProject(projectName, discoverProjects(true)), 7000);
  return Boolean(created);
}

async function moveConversationToProjectInner(projectName: string, options: AutomationOptions): Promise<boolean> {
  if (options.dryRun) {
    logger.info(`Dry run: would move conversation to ${projectName}`);
    return true;
  }

  const existing = findExistingProject(projectName, discoverProjects(true));
  if (!existing) {
    if (!options.autoCreateProjects) {
      logger.warn(`Project does not exist and auto-create is disabled: ${projectName}`);
      return false;
    }
    const created = await createProject(projectName, options);
    if (!created) {
      return false;
    }
  }

  if (Date.now() < rateLimitedUntil) {
    showToast("ChatGPT is rate limiting requests. Paused for a few minutes.");
    return false;
  }

  // Preferred path: ChatGPT's own move request, verified by re-reading the chat.
  const projectId = findExistingProject(projectName, discoverProjects(true))?.id;
  const conversationId = conversationIdFromPath(location.pathname);
  if (options.useDirectMove && !directUnavailable && projectId && conversationId) {
    const direct = await moveConversationDirect(conversationId, projectId);
    if (direct.status === "moved") {
      return true;
    }
    if (direct.status === "rate-limited") {
      rateLimitedUntil = Date.now() + 5 * 60 * 1000;
      showToast("ChatGPT is rate limiting requests (429). Paused for 5 minutes.");
      return false;
    }
    logger.warn(`Direct move unavailable (${direct.reason}); falling back to menu clicks`);
    // 404/500 are per-chat; only a 403 (possible bot protection) turns the direct path off.
    if (direct.reason.includes("403")) {
      directUnavailable = true;
    }
  }

  const menuOpened = await openCurrentConversationMenu();
  if (!menuOpened) {
    logger.warn("Could not open current conversation menu");
    return false;
  }

  await new Promise((resolve) => window.setTimeout(resolve, 600));

  const moveItem = await selectMenuItem(
    ["move to project", "add to project", "move to"],
    6000,
    true
  );
  if (!moveItem) {
    logger.warn("Could not find Move to Project menu item");
    return false;
  }

  // openRadixSubmenu (called inside selectMenuItem) already tried multiple
  // strategies and verified the submenu appeared. Just a brief settle.
  await new Promise((resolve) => window.setTimeout(resolve, 150));

  // Look for the submenu container that opened as a result of hovering
  const submenuContainer = await waitFor(() => {
    // The submenu is a separate [role="menu"] that is NOT the original dropdown.
    // It's controlled by the trigger via aria-controls.
    const controlledId = moveItem.getAttribute("aria-controls");
    if (controlledId) {
      const controlled = document.getElementById(controlledId) as HTMLElement | null;
      if (controlled) {
        return controlled;
      }
    }
    // Fallback: find the most recently rendered radix menu content
    const allMenus = [...document.querySelectorAll<HTMLElement>("[data-radix-menu-content][role='menu']")];
    // The submenu is usually the last one rendered in the DOM
    return allMenus.length > 1 ? allMenus[allMenus.length - 1]! : null;
  }, 5000);

  if (!submenuContainer) {
    logger.warn("Submenu did not appear after hovering Move to Project");
    return false;
  }

  const projectOption = await waitFor(
    () => findClickableInContainer(submenuContainer, [projectName]),
    7000
  );
  if (!projectOption) {
    logger.warn(`Could not find target project option: ${projectName}`);
    return false;
  }

  clickElement(projectOption);
  const confirm = await waitFor(() => findClickableByText(["move", "confirm", "done"], true), 1500);
  if (confirm) {
    clickElement(confirm);
  }

  // Verify: after a successful selection Radix closes every open menu. If the
  // menus are still open the click did not register, so report failure
  // instead of silently claiming the move happened.
  const closed = await waitFor(() => (document.querySelector("[data-radix-menu-content][role='menu']") ? null : true), 3000);
  if (!closed) {
    logger.warn(`Menu stayed open after selecting ${projectName}; move not confirmed`);
    return false;
  }

  // Best-effort second check: after a move ChatGPT normally navigates to the
  // chat's URL inside the project (/g/g-p-…/c/<id>). ChatGPT's markup is not a
  // stable API, so a missing signal is logged but not treated as failure.
  const landed = await waitFor(() => (/\/g\/g-p-[^/]+\/c\//.test(location.pathname) ? true : null), 5000);
  if (!landed) {
    logger.warn(`Selected ${projectName} and menus closed, but could not confirm the chat landed in the project`);
  }
  return true;
}

function closeOpenMenus(): void {
  for (let i = 0; i < 3 && document.querySelector("[data-radix-menu-content][role='menu']"); i += 1) {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  }
}

export async function moveConversationToProject(projectName: string, options: AutomationOptions): Promise<boolean> {
  const ok = await moveConversationToProjectInner(projectName, options);
  if (!ok && !options.dryRun) {
    // Don't leave a half-open menu covering the page after a failed attempt.
    closeOpenMenus();
    // Manual fallback: tell the user exactly how to finish the move by hand.
    showToast(`Couldn't move this chat automatically. Use ⋯ → Move to project → ${projectName}.`);
  }
  return ok;
}

/**
 * Non-destructive check of every UI step the mover depends on, so a ChatGPT
 * redesign shows up as a clear "step N failed" instead of silent move failures.
 * Opens the current chat's menu and submenu, then closes them; moves nothing.
 */
export async function runSelfTest(): Promise<string[]> {
  const lines: string[] = [];
  const pass = (msg: string) => lines.push(`✓ ${msg}`);
  const fail = (msg: string) => lines.push(`✗ ${msg}`);

  if (!/\/c\/[^/?#]+/.test(location.pathname)) {
    return ["✗ Open a chat first (self-test uses the current chat's menu)."];
  }
  try {
    const projects = discoverProjects(true);
    projects.length > 0 ? pass(`Found ${projects.length} project(s) in the sidebar`) : fail("No projects found in the sidebar");

    if (!(await openCurrentConversationMenu())) {
      fail("Could not open the chat's ⋯ menu");
      return lines;
    }
    pass("Opened the chat's ⋯ menu");
    await new Promise((resolve) => window.setTimeout(resolve, 600));

    const moveItem = await selectMenuItem(["move to project", "add to project", "move to"], 4000, true);
    if (!moveItem) {
      fail('Could not find the "Move to project" item');
      return lines;
    }
    pass('Found "Move to project"');

    const submenu = await waitFor(() => {
      const menus = [...document.querySelectorAll<HTMLElement>("[data-radix-menu-content][role='menu']")];
      return menus.length > 1 ? menus[menus.length - 1]! : null;
    }, 3000);
    if (!submenu) {
      fail("The project submenu did not open");
      return lines;
    }
    const entries = submenu.querySelectorAll("[role='menuitem'], [role='menuitemradio'], [role='option']").length;
    pass(`Project submenu opened (${entries} entries)`);
  } catch (error) {
    fail(`Unexpected error: ${String(error)}`);
  } finally {
    closeOpenMenus();
  }
  return lines;
}

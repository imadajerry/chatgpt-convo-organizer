import { clickElement, findClickableByText, normalizeText, setNativeValue, waitFor } from "./dom-utils";
import { findExistingProject, discoverProjects } from "./project-manager";
import { logger } from "./logger";

export interface AutomationOptions {
  dryRun: boolean;
  autoCreateProjects: boolean;
}

async function selectMenuItem(labels: string[], timeoutMs = 4500): Promise<boolean> {
  const item = await waitFor(() => findClickableByText(labels), timeoutMs);
  if (!item) {
    return false;
  }
  clickElement(item);
  return true;
}

async function openCurrentConversationMenu(): Promise<boolean> {
  const activeLink = document.querySelector<HTMLElement>("nav a[aria-current='page'], aside a[aria-current='page']");
  const row = activeLink?.closest<HTMLElement>("li, [role='listitem'], div");
  const buttons = row ? [...row.querySelectorAll<HTMLElement>("button, [role='button']")] : [];
  const menuButton = buttons.find((button) => {
    const label = normalizeText(button.getAttribute("aria-label") ?? button.innerText);
    return label.includes("option") || label.includes("menu") || label.includes("more") || button.innerText.trim() === "";
  });

  if (menuButton) {
    clickElement(menuButton);
    return true;
  }

  activeLink?.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
  const fallback = await waitFor(() => findClickableByText(["more", "options"]), 2000);
  if (fallback) {
    clickElement(fallback);
    return true;
  }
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

export async function moveConversationToProject(projectName: string, options: AutomationOptions): Promise<boolean> {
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

  const menuOpened = await openCurrentConversationMenu();
  if (!menuOpened) {
    logger.warn("Could not open current conversation menu");
    return false;
  }

  const moveItemSelected = await selectMenuItem(["move to project", "move"]);
  if (!moveItemSelected) {
    logger.warn("Could not find Move to Project menu item");
    return false;
  }

  const projectOption = await waitFor(() => findClickableByText([projectName]), 5000);
  if (!projectOption) {
    logger.warn(`Could not find target project option: ${projectName}`);
    return false;
  }

  clickElement(projectOption);
  const confirm = await waitFor(() => findClickableByText(["move", "confirm", "done"]), 1500);
  if (confirm) {
    clickElement(confirm);
  }
  return true;
}

import { normalizeText } from "./dom-utils";
import type { ProjectInfo } from "./types";

let cachedProjects: ProjectInfo[] = [];
let cachedAt = 0;
let knownProjectNames: string[] = [];

const PROJECT_SECTION_HINTS = ["project", "projects"];

function mergeProjects(projects: ProjectInfo[]): ProjectInfo[] {
  const merged = new Map<string, ProjectInfo>();
  for (const project of projects) {
    merged.set(normalizeText(project.name), project);
  }
  for (const name of knownProjectNames) {
    if (!merged.has(normalizeText(name))) {
      merged.set(normalizeText(name), { name, elementText: name });
    }
  }
  return [...merged.values()];
}

export function setKnownProjectNames(projectNames: string[]): void {
  knownProjectNames = [...new Set(projectNames.map((name) => name.trim()).filter(Boolean))];
  cachedProjects = mergeProjects(cachedProjects);
}

function levenshtein(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        current[j - 1]! + 1,
        previous[j]! + 1,
        previous[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[b.length] ?? 0;
}

export function similarity(a: string, b: string): number {
  const left = normalizeText(a);
  const right = normalizeText(b);
  if (!left || !right) {
    return 0;
  }
  if (left === right) {
    return 1;
  }
  if (left.includes(right) || right.includes(left)) {
    return 0.88;
  }
  const distance = levenshtein(left, right);
  return 1 - distance / Math.max(left.length, right.length);
}

export function discoverProjects(force = false): ProjectInfo[] {
  if (!force && Date.now() - cachedAt < 10000) {
    return cachedProjects;
  }

  const links = [...document.querySelectorAll<HTMLElement>("nav a, aside a, [role='treeitem'], [role='listitem'] a")];
  const projects = new Map<string, ProjectInfo>();

  for (const link of links) {
    const text = link.innerText.trim();
    if (!text || text.length > 80) {
      continue;
    }
    const href = link instanceof HTMLAnchorElement ? link.href : "";
    const context = normalizeText(`${href} ${link.parentElement?.innerText ?? ""} ${link.closest("section")?.textContent ?? ""}`);
    const looksLikeProject = context.includes("/g/") || PROJECT_SECTION_HINTS.some((hint) => context.includes(hint));
    if (looksLikeProject) {
      projects.set(normalizeText(text), { name: text, elementText: text });
    }
  }

  cachedProjects = mergeProjects([...projects.values()]);
  cachedAt = Date.now();
  return cachedProjects;
}

export function findExistingProject(targetName: string, projects = discoverProjects()): ProjectInfo | null {
  let best: { project: ProjectInfo; score: number } | null = null;
  for (const project of projects) {
    const score = similarity(targetName, project.name);
    if (!best || score > best.score) {
      best = { project, score };
    }
  }
  return best && best.score >= 0.78 ? best.project : null;
}

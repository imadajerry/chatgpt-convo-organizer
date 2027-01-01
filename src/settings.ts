import { clearOrganizerData, cloneDefaultSettings, getSettings, saveSettings } from "./storage-manager";
import type { OrganizerSettings } from "./types";

const controls = {
  enabled: document.querySelector<HTMLInputElement>("#enabled")!,
  dryRun: document.querySelector<HTMLInputElement>("#dryRun")!,
  autoCreateProjects: document.querySelector<HTMLInputElement>("#autoCreateProjects")!,
  useDirectMove: document.querySelector<HTMLInputElement>("#useDirectMove")!,
  autoScrollSidebar: document.querySelector<HTMLInputElement>("#autoScrollSidebar")!,
  titleOnlyClassification: document.querySelector<HTMLInputElement>("#titleOnlyClassification")!,
  debug: document.querySelector<HTMLInputElement>("#debug")!,
  autoMoveThreshold: document.querySelector<HTMLInputElement>("#autoMoveThreshold")!,
  approvalThreshold: document.querySelector<HTMLInputElement>("#approvalThreshold")!,
  minMessages: document.querySelector<HTMLInputElement>("#minMessages")!,
  rules: document.querySelector<HTMLTextAreaElement>("#rules")!,
  save: document.querySelector<HTMLButtonElement>("#save")!,
  reset: document.querySelector<HTMLButtonElement>("#reset")!,
  clearData: document.querySelector<HTMLButtonElement>("#clearData")!,
  status: document.querySelector<HTMLElement>("#status")!
};

function render(settings: OrganizerSettings): void {
  controls.enabled.checked = settings.enabled;
  controls.dryRun.checked = settings.dryRun;
  controls.autoCreateProjects.checked = settings.autoCreateProjects;
  controls.useDirectMove.checked = settings.useDirectMove;
  controls.autoScrollSidebar.checked = settings.autoScrollSidebar;
  controls.titleOnlyClassification.checked = settings.titleOnlyClassification;
  controls.debug.checked = settings.debug;
  controls.autoMoveThreshold.value = String(settings.autoMoveThreshold);
  controls.approvalThreshold.value = String(settings.approvalThreshold);
  controls.minMessages.value = String(settings.minMessages);
  controls.rules.value = JSON.stringify(settings.rules, null, 2);
}

function readSettings(previous: OrganizerSettings): OrganizerSettings {
  const rules = JSON.parse(controls.rules.value) as OrganizerSettings["rules"];
  return {
    ...previous,
    enabled: controls.enabled.checked,
    dryRun: controls.dryRun.checked,
    autoCreateProjects: controls.autoCreateProjects.checked,
    useDirectMove: controls.useDirectMove.checked,
    autoScrollSidebar: controls.autoScrollSidebar.checked,
    titleOnlyClassification: controls.titleOnlyClassification.checked,
    debug: controls.debug.checked,
    autoMoveThreshold: Number(controls.autoMoveThreshold.value),
    approvalThreshold: Number(controls.approvalThreshold.value),
    minMessages: Number(controls.minMessages.value),
    rules
  };
}

async function boot(): Promise<void> {
  let settings = await getSettings();
  render(settings);

  controls.save.addEventListener("click", async () => {
    try {
      settings = readSettings(settings);
      await saveSettings(settings);
      controls.status.textContent = "Saved";
    } catch (error) {
      controls.status.textContent = error instanceof Error ? error.message : "Invalid settings";
    }
  });

  controls.reset.addEventListener("click", async () => {
    settings = cloneDefaultSettings();
    await saveSettings(settings);
    render(settings);
    controls.status.textContent = "Reset";
  });

  controls.clearData.addEventListener("click", async () => {
    const confirmed = window.confirm(
      "Clear Project Organizer local data? This removes settings, decisions, ignored chat IDs, aliases, learned keyword boosts, remembered project names, panel position, and the last review session stored by this extension."
    );
    if (!confirmed) {
      return;
    }

    await clearOrganizerData();
    settings = await getSettings();
    render(settings);
    controls.status.textContent = "Local data cleared";
  });
}

void boot();

import type { OrganizerSettings } from "./types";

export class Logger {
  private settings: Pick<OrganizerSettings, "debug"> = { debug: false };

  setSettings(settings: Pick<OrganizerSettings, "debug">): void {
    this.settings = settings;
  }

  info(message: string, data?: unknown): void {
    if (this.settings.debug) {
      console.info(`[Project Organizer] ${message}`, data ?? "");
    }
  }

  warn(message: string, data?: unknown): void {
    console.warn(`[Project Organizer] ${message}`, data ?? "");
  }

  error(message: string, data?: unknown): void {
    console.error(`[Project Organizer] ${message}`, data ?? "");
  }
}

export const logger = new Logger();

export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export function visible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
}

export function findClickableByText(labels: string[]): HTMLElement | null {
  const normalizedLabels = labels.map(normalizeText);
  const candidates = [
    ...document.querySelectorAll<HTMLElement>("button, a, [role='button'], [role='menuitem'], [role='option']")
  ];

  return candidates.find((element) => {
    if (!visible(element)) {
      return false;
    }
    const text = normalizeText(element.innerText || element.getAttribute("aria-label") || "");
    return normalizedLabels.some((label) => text === label || text.includes(label));
  }) ?? null;
}

export function clickElement(element: HTMLElement): void {
  element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
  element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
  element.click();
}

export async function waitFor<T>(operation: () => T | null, timeoutMs = 5000, intervalMs = 150): Promise<T | null> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    const result = operation();
    if (result) {
      return result;
    }
    await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
  }
  return null;
}

export function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

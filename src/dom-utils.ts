export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export function visible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
}

export function findClickableByText(labels: string[], inMenu = false): HTMLElement | null {
  const normalizedLabels = labels.map(normalizeText);
  
  const candidates = [
    ...document.querySelectorAll<HTMLElement>(
      "button, a, [role='button'], [role='menuitem'], [role='menuitemradio'], "
      + "[role='option'], [data-radix-collection-item], "
      + "div[tabindex], li[tabindex], span[tabindex], "
      + "[data-testid] div, [class*='menu'] div, [class*='popover'] div, "
      + "li, div[role='dialog'] div"
    )
  ];

  const sidebars = [...document.querySelectorAll<HTMLElement>("nav, aside")];

  const found = candidates.find((element) => {
    if (!visible(element)) {
      return false;
    }
    
    // If we're looking for a menu item, explicitly reject anything in the main sidebar
    // to prevent accidental navigation clicks.
    if (inMenu && sidebars.some(sidebar => sidebar.contains(element))) {
      return false;
    }

    const text = normalizeText(element.textContent || element.getAttribute("aria-label") || "");
    return normalizedLabels.some((label) => text === label || text.includes(label));
  });

  if (found) {
    // If we matched an inner span/div, return its interactive container if possible.
    const interactiveContainer = found.closest<HTMLElement>("[role='menuitem'], [role='option'], button, a");
    return interactiveContainer ?? found;
  }
  
  return null;
}

/**
 * Get React's internal props attached to a DOM element.
 * React 17+ attaches props via a key like `__reactProps$abc123`.
 */
function getReactProps(element: HTMLElement): Record<string, unknown> | null {
  const key = Object.keys(element).find((k) => k.startsWith("__reactProps$"));
  return key ? (element as unknown as Record<string, unknown>)[key] as Record<string, unknown> : null;
}

/**
 * Walk up the React fiber tree from a DOM element to find a fiber with a
 * specific prop handler, then call it.
 */
function callReactHandler(element: HTMLElement, handlerName: string, syntheticEvent: unknown): boolean {
  // Try direct props first
  const props = getReactProps(element);
  if (props && typeof props[handlerName] === "function") {
    (props[handlerName] as (e: unknown) => void)(syntheticEvent);
    return true;
  }

  // Walk up parent elements looking for the handler (Radix often puts handlers
  // on wrapper divs above the visible element)
  let current: HTMLElement | null = element.parentElement;
  for (let depth = 0; current && depth < 5; depth += 1) {
    const parentProps = getReactProps(current);
    if (parentProps && typeof parentProps[handlerName] === "function") {
      (parentProps[handlerName] as (e: unknown) => void)(syntheticEvent);
      return true;
    }
    current = current.parentElement;
  }
  return false;
}

/**
 * Build a minimal synthetic-event-like object that satisfies React/Radix
 * handler expectations (pointerType, defaultPrevented, preventDefault, etc.).
 */
function makeSyntheticPointerEvent(element: HTMLElement, type: string): Record<string, unknown> {
  const rect = element.getBoundingClientRect();
  let prevented = false;
  return {
    type,
    target: element,
    currentTarget: element,
    pointerType: "mouse",
    pointerId: 1,
    clientX: rect.left + rect.width / 2,
    clientY: rect.top + rect.height / 2,
    get defaultPrevented() { return prevented; },
    preventDefault() { prevented = true; },
    stopPropagation() { /* noop */ },
    isPropagationStopped() { return false; },
    nativeEvent: { type, pointerType: "mouse" }
  };
}

export function hoverElement(element: HTMLElement): void {
  element.focus({ preventScroll: true });
  const rect = element.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const pointerShared = { cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: "mouse" as const, width: 1, height: 1, pressure: 0 };
  const mouseShared = { bubbles: true, cancelable: true, clientX: x, clientY: y };

  // Dispatch native events (pointerenter/mouseenter don't bubble per spec)
  element.dispatchEvent(new PointerEvent("pointerover", { ...pointerShared, bubbles: true }));
  element.dispatchEvent(new PointerEvent("pointerenter", { ...pointerShared, bubbles: false }));
  element.dispatchEvent(new MouseEvent("mouseover", mouseShared));
  element.dispatchEvent(new MouseEvent("mouseenter", { ...mouseShared, bubbles: false }));
  element.dispatchEvent(new PointerEvent("pointermove", { ...pointerShared, bubbles: true }));
  element.dispatchEvent(new MouseEvent("mousemove", mouseShared));

  // Also try calling React handlers directly — this is the most reliable method
  const syntheticMove = makeSyntheticPointerEvent(element, "pointermove");
  callReactHandler(element, "onPointerMove", syntheticMove);
  const syntheticEnter = makeSyntheticPointerEvent(element, "pointerenter");
  callReactHandler(element, "onPointerEnter", syntheticEnter);
}

export function clickElement(element: HTMLElement): void {
  hoverElement(element);
  const rect = element.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  const shared = { bubbles: true, cancelable: true, clientX: x, clientY: y };
  element.dispatchEvent(new PointerEvent("pointerdown", { ...shared, pointerId: 1, pointerType: "mouse" }));
  element.dispatchEvent(new MouseEvent("mousedown", shared));
  element.dispatchEvent(new PointerEvent("pointerup", { ...shared, pointerId: 1, pointerType: "mouse" }));
  element.dispatchEvent(new MouseEvent("mouseup", shared));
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

export function isSubmenuTrigger(element: HTMLElement): boolean {
  return element.hasAttribute("data-has-submenu") || element.getAttribute("aria-haspopup") === "menu";
}

export function findClickableInContainer(container: HTMLElement, labels: string[]): HTMLElement | null {
  const normalizedLabels = labels.map(normalizeText);
  const candidates = [
    ...container.querySelectorAll<HTMLElement>(
      "button, a, [role='button'], [role='menuitem'], [role='menuitemradio'], "
      + "[role='option'], [data-radix-collection-item], "
      + "div[tabindex], li[tabindex], span[tabindex]"
    )
  ];

  const found = candidates.find((element) => {
    if (!visible(element)) {
      return false;
    }
    const text = normalizeText(element.textContent || element.getAttribute("aria-label") || "");
    return normalizedLabels.some((label) => text === label || text.includes(label));
  });

  if (found) {
    const interactiveContainer = found.closest<HTMLElement>("[role='menuitem'], [role='option'], button, a");
    return interactiveContainer ?? found;
  }
  return null;
}

/**
 * Try multiple strategies to open a Radix UI submenu. Returns true if the
 * submenu appeared (detected by `aria-expanded="true"` or a new `[role="menu"]`).
 */
export async function openRadixSubmenu(trigger: HTMLElement): Promise<boolean> {
  const menuCountBefore = document.querySelectorAll("[data-radix-menu-content][role='menu']").length;

  function submenuAppeared(): boolean {
    // Check if the trigger itself reports open
    if (trigger.getAttribute("aria-expanded") === "true" || trigger.getAttribute("data-state") === "open") {
      return true;
    }
    // Check if a new menu container appeared
    return document.querySelectorAll("[data-radix-menu-content][role='menu']").length > menuCountBefore;
  }

  // Strategy 1: Call React's onClick directly via __reactProps$.
  // Radix SubTrigger's onClick calls context.onOpenChange(true).
  const clickEvent = makeSyntheticPointerEvent(trigger, "click");
  (clickEvent as Record<string, unknown>).defaultPrevented = false;
  callReactHandler(trigger, "onClick", clickEvent);
  await new Promise((resolve) => window.setTimeout(resolve, 150));
  if (submenuAppeared()) return true;

  // Strategy 2: Call React's onPointerMove directly.
  // Radix SubTrigger uses onPointerMove to open after a 100ms timer.
  const moveEvent = makeSyntheticPointerEvent(trigger, "pointermove");
  callReactHandler(trigger, "onPointerMove", moveEvent);
  await new Promise((resolve) => window.setTimeout(resolve, 250));
  if (submenuAppeared()) return true;

  // Strategy 3: Full hover event sequence (native DOM events).
  hoverElement(trigger);
  await new Promise((resolve) => window.setTimeout(resolve, 300));
  if (submenuAppeared()) return true;

  // Strategy 4: Keyboard — focus + ArrowRight.
  trigger.focus({ preventScroll: true });
  const kbShared = { bubbles: true, cancelable: true };
  trigger.dispatchEvent(new KeyboardEvent("keydown", { ...kbShared, key: "ArrowRight", code: "ArrowRight" }));
  trigger.dispatchEvent(new KeyboardEvent("keyup", { ...kbShared, key: "ArrowRight", code: "ArrowRight" }));
  // Also try calling React's onKeyDown directly
  const keyEvent = { type: "keydown", key: "ArrowRight", code: "ArrowRight", defaultPrevented: false, preventDefault() { /* noop */ }, stopPropagation() { /* noop */ }, target: trigger, currentTarget: trigger, nativeEvent: { key: "ArrowRight" } };
  callReactHandler(trigger, "onKeyDown", keyEvent);
  await new Promise((resolve) => window.setTimeout(resolve, 200));
  if (submenuAppeared()) return true;

  // Strategy 5: Last resort — plain .click() which may trigger React's onClick
  // through the normal DOM event bubble path.
  trigger.click();
  await new Promise((resolve) => window.setTimeout(resolve, 200));
  return submenuAppeared();
}

export function keyboardSelectElement(element: HTMLElement): void {
  element.focus({ preventScroll: true });
  
  // Radix UI Submenus open on ArrowRight. Normal items trigger on Enter/Space.
  const shared = { bubbles: true, cancelable: true };
  
  element.dispatchEvent(new KeyboardEvent("keydown", { ...shared, key: "ArrowRight", code: "ArrowRight" }));
  element.dispatchEvent(new KeyboardEvent("keyup", { ...shared, key: "ArrowRight", code: "ArrowRight" }));
  
  element.dispatchEvent(new KeyboardEvent("keydown", { ...shared, key: "Enter", code: "Enter" }));
  element.dispatchEvent(new KeyboardEvent("keyup", { ...shared, key: "Enter", code: "Enter" }));
  
  // Also try calling React onClick directly
  const clickEvent = makeSyntheticPointerEvent(element, "click");
  callReactHandler(element, "onClick", clickEvent);
  
  // Fallback native click just in case
  element.click();
}

export function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

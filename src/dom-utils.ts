export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export function visible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
}


/**
 * Pick the best element for a label. `includes` matching also matches every
 * ancestor (e.g. the whole menu container contains the text "Move to project"),
 * so prefer exact matches, then real menu items, then the smallest element.
 */
function pickBestMatch(matches: HTMLElement[], normalizedLabels: string[]): HTMLElement | null {
  const textOf = (el: HTMLElement) => normalizeText(el.textContent || el.getAttribute("aria-label") || "");
  const score = (el: HTMLElement) => {
    const text = textOf(el);
    const exact = normalizedLabels.includes(text) ? 0 : 1000000;
    const role = el.matches("[role='menuitem'], [role='menuitemradio'], [role='option'], button, a") ? 0 : 100000;
    return exact + role + text.length;
  };
  return matches.length ? matches.reduce((best, el) => (score(el) < score(best) ? el : best)) : null;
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

  const found = pickBestMatch(candidates.filter((element) => {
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
  }), normalizedLabels);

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

/**
 * Resolve as soon as `operation` returns a truthy value. Re-checks on every DOM
 * mutation (so React re-renders and portals are noticed immediately) with a
 * slow interval as a safety net for non-DOM changes such as URL updates.
 */
export function waitFor<T>(operation: () => T | null, timeoutMs = 5000, intervalMs = 150): Promise<T | null> {
  return new Promise((resolve) => {
    let done = false;
    let observer: MutationObserver | null = null;
    let interval = 0;
    let timeout = 0;
    const finish = (value: T | null) => {
      if (done) return;
      done = true;
      observer?.disconnect();
      window.clearInterval(interval);
      window.clearTimeout(timeout);
      resolve(value);
    };
    const check = () => {
      const result = operation();
      if (result) finish(result);
    };
    check();
    if (done) return;
    observer = new MutationObserver(check);
    observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true });
    interval = window.setInterval(check, intervalMs);
    timeout = window.setTimeout(() => finish(null), timeoutMs);
  });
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

  const found = pickBestMatch(candidates.filter((element) => {
    if (!visible(element)) {
      return false;
    }
    const text = normalizeText(element.textContent || element.getAttribute("aria-label") || "");
    return normalizedLabels.some((label) => text === label || text.includes(label));
  }), normalizedLabels);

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
  if (!trigger.isConnected) {
    return false;
  }
  const menuCountBefore = document.querySelectorAll("[data-radix-menu-content][role='menu']").length;

  function submenuAppeared(): boolean {
    // Check if the trigger itself reports open
    if (trigger.getAttribute("aria-expanded") === "true" || trigger.getAttribute("data-state") === "open") {
      return true;
    }
    // Check if a new menu container appeared
    return document.querySelectorAll("[data-radix-menu-content][role='menu']").length > menuCountBefore;
  }

  // Strategy 0: Real keyboard event. Radix SubTrigger opens on ArrowRight via
  // onKeyDown, which reads only event.key, so a native event works fine.
  trigger.focus({ preventScroll: true });
  trigger.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "ArrowRight", code: "ArrowRight" }));
  await new Promise((resolve) => window.setTimeout(resolve, 200));
  if (submenuAppeared()) return true;

  // Strategy 1: Call React's onClick directly via __reactProps$.
  // Radix SubTrigger's onClick calls context.onOpenChange(true).
  const clickEvent = makeSyntheticPointerEvent(trigger, "click");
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

/** Select a plain (non-submenu) menu item exactly once. */
export function keyboardSelectElement(element: HTMLElement): void {
  if (!element.isConnected) {
    return;
  }
  // Radix items select on click (Enter/Space just call .click() internally),
  // so one full pointer sequence is enough. Firing Enter + click too would
  // select twice.
  clickElement(element);
}

export function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
  descriptor?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

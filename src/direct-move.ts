/**
 * Move a chat into a Project with the same request ChatGPT's own page sends
 * (PATCH /backend-api/conversation/{id} with {"gizmo_id": "<project id>"}),
 * instead of clicking through menus.
 *
 * This endpoint is undocumented and was only reported by other open-source
 * projects, so every call is verified by re-reading the chat, and callers
 * fall back to the menu automation when it fails. The session token is read
 * and used inside the page only; it is never logged or stored.
 */

export type DirectMoveResult =
  | { status: "moved" }
  | { status: "unavailable"; reason: string } // caller should fall back to clicking
  | { status: "rate-limited" }; // caller should stop and back off

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Project ids look like `g-p-<32 hex>` inside sidebar URLs such as /g/g-p-<hex>-name/project. */
export function extractProjectId(href: string): string | null {
  return href.match(/\/g\/(g-p-[0-9a-f]{32})/i)?.[1] ?? null;
}

export function conversationIdFromPath(pathname: string): string | null {
  return pathname.match(/\/c\/([0-9a-f-]{36})/i)?.[1] ?? null;
}

async function getAccessToken(fetchImpl: FetchLike): Promise<string | null> {
  const response = await fetchImpl("/api/auth/session", { credentials: "include" });
  if (!response.ok) {
    return null;
  }
  const data = (await response.json()) as { accessToken?: string };
  return data.accessToken ?? null;
}

export async function moveConversationDirect(
  conversationId: string,
  projectId: string,
  fetchImpl: FetchLike = (input, init) => fetch(input, init)
): Promise<DirectMoveResult> {
  try {
    const token = await getAccessToken(fetchImpl);
    if (!token) {
      return { status: "unavailable", reason: "no session token" };
    }
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    const url = `/backend-api/conversation/${conversationId}`;

    const patch = await fetchImpl(url, {
      method: "PATCH",
      headers,
      credentials: "include",
      body: JSON.stringify({ gizmo_id: projectId })
    });
    if (patch.status === 429) {
      return { status: "rate-limited" };
    }
    if (!patch.ok) {
      // 403 may be bot protection: do not work around it, use the normal UI.
      return { status: "unavailable", reason: `PATCH returned ${patch.status}` };
    }

    // Verify: re-read the chat and confirm it now belongs to the project.
    const check = await fetchImpl(url, { headers, credentials: "include" });
    if (check.status === 429) {
      return { status: "rate-limited" };
    }
    if (!check.ok) {
      return { status: "unavailable", reason: `verify returned ${check.status}` };
    }
    const chat = (await check.json()) as { gizmo_id?: string | null };
    return chat.gizmo_id === projectId
      ? { status: "moved" }
      : { status: "unavailable", reason: "request accepted but chat is not in the project" };
  } catch (error) {
    return { status: "unavailable", reason: error instanceof Error ? error.message : "request failed" };
  }
}

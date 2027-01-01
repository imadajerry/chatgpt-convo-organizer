import { test } from "node:test";
import assert from "node:assert/strict";
import { conversationIdFromPath, extractProjectId, moveConversationDirect } from "../src/direct-move";

const CHAT = "12345678-1234-1234-1234-123456789abc";
const PROJECT = "g-p-0123456789abcdef0123456789abcdef";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

test("extracts ids from URLs", () => {
  assert.equal(extractProjectId(`https://chatgpt.com/g/${PROJECT}-my-project/project`), PROJECT);
  assert.equal(extractProjectId("https://chatgpt.com/c/abc"), null);
  assert.equal(conversationIdFromPath(`/c/${CHAT}`), CHAT);
  assert.equal(conversationIdFromPath("/"), null);
});

function fakeFetch(opts: { patch?: number; gizmoAfter?: string | null; get?: number }) {
  const calls: { url: string; method: string; body?: string }[] = [];
  const fn = async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body as string | undefined });
    if (url === "/api/auth/session") return json({ accessToken: "secret" });
    if (method === "PATCH") return json({ success: true }, opts.patch ?? 200);
    return json({ gizmo_id: opts.gizmoAfter ?? null }, opts.get ?? 200);
  };
  return { fn, calls };
}

test("moves and verifies", async () => {
  const f = fakeFetch({ gizmoAfter: PROJECT });
  assert.deepEqual(await moveConversationDirect(CHAT, PROJECT, f.fn), { status: "moved" });
  const patch = f.calls.find((c) => c.method === "PATCH")!;
  assert.equal(patch.url, `/backend-api/conversation/${CHAT}`);
  assert.equal(patch.body, JSON.stringify({ gizmo_id: PROJECT }));
});

test("accepted request that did not land is not reported as moved", async () => {
  const r = await moveConversationDirect(CHAT, PROJECT, fakeFetch({ gizmoAfter: null }).fn);
  assert.equal(r.status, "unavailable");
});

test("429 asks the caller to stop", async () => {
  assert.deepEqual(await moveConversationDirect(CHAT, PROJECT, fakeFetch({ patch: 429 }).fn), { status: "rate-limited" });
});

test("404 falls back", async () => {
  const r = await moveConversationDirect(CHAT, PROJECT, fakeFetch({ patch: 404 }).fn);
  assert.equal(r.status, "unavailable");
});

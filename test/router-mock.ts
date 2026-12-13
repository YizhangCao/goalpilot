import { vi } from "vitest";

/** Shared spies for `useRouter().refresh` and `.push` in component tests. */
export const refresh = vi.fn();
export const push = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push, replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
}));

/** Stubs global fetch with a single JSON (or empty) response and returns the spy. */
export function mockFetch(status: number, body?: unknown) {
  const fetchMock = vi.fn(async () =>
    body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

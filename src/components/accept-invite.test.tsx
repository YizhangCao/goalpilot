import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { mockFetch, push } from "../../test/router-mock";
import { AcceptInvite } from "./accept-invite";

const TOKEN = "A".repeat(43);

beforeEach(() => push.mockClear());

describe("AcceptInvite", () => {
  it("accepts only on a click, then opens the user's goals", async () => {
    const fetchMock = mockFetch(200, { userId: "user-alice" });
    const user = userEvent.setup();
    render(<AcceptInvite token={TOKEN} />);
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Accept invite" }));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/coach/user-alice"));
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/invites/accept");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ token: TOKEN });
  });

  it("shows the server's message when the invite can't be accepted", async () => {
    mockFetch(410, {
      error: "This invite link has expired. Ask for a new one.",
      reason: "expired",
    });
    const user = userEvent.setup();
    render(<AcceptInvite token={TOKEN} />);

    await user.click(screen.getByRole("button", { name: "Accept invite" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("has expired");
    expect(push).not.toHaveBeenCalled();
  });

  it("falls back to a generic message when the response has none", async () => {
    mockFetch(500);
    const user = userEvent.setup();
    render(<AcceptInvite token={TOKEN} />);

    await user.click(screen.getByRole("button", { name: "Accept invite" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't accept the invite");
  });
});

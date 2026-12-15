import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { mockFetch, refresh } from "../../test/router-mock";
import { CoachInvites, type CoachLinkItem } from "./coach-invites";

const TOKEN = "A".repeat(43);

const links: CoachLinkItem[] = [
  {
    id: "link-active",
    status: "active",
    coachName: "Erin E.",
    expiresAt: "2026-12-19T12:00:00.000Z",
  },
  {
    id: "link-invited",
    status: "invited",
    coachName: null,
    expiresAt: "2026-12-19T12:00:00.000Z",
  },
  {
    id: "link-revoked",
    status: "revoked",
    coachName: "Old Coach",
    expiresAt: "2026-12-01T12:00:00.000Z",
  },
];

beforeEach(() => refresh.mockClear());

describe("CoachInvites", () => {
  it("creates an invite and shows the full link once, with how to share it", async () => {
    const fetchMock = mockFetch(201, { id: "new", invitePath: `/invite/${TOKEN}` });
    const user = userEvent.setup();
    render(<CoachInvites links={[]} />);

    await user.click(screen.getByRole("button", { name: "Create invite link" }));

    const field = await screen.findByLabelText("Invite link");
    expect(field).toHaveValue(`${window.location.origin}/invite/${TOKEN}`);
    expect(field).toHaveAttribute("readonly");
    expect(screen.getByText(/works once and expires in 7 days/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/coach-links",
      expect.objectContaining({ method: "POST" }),
    );
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("shows an error if the invite can't be created", async () => {
    mockFetch(500, { error: "Something went wrong" });
    const user = userEvent.setup();
    render(<CoachInvites links={[]} />);

    await user.click(screen.getByRole("button", { name: "Create invite link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create an invite");
    expect(screen.queryByLabelText("Invite link")).toBeNull();
  });

  it("lists links with who coaches and offers Revoke only on live ones", () => {
    render(<CoachInvites links={links} />);

    const items = within(screen.getByRole("list", { name: "Coach links" })).getAllByRole(
      "listitem",
    );
    expect(items[0]).toHaveTextContent("Erin E.");
    expect(items[0]).toHaveTextContent("Active");
    expect(items[1]).toHaveTextContent("Invite pending");
    expect(items[2]).toHaveTextContent("Revoked");
    expect(within(items[0]!).getByRole("button", { name: "Revoke Erin E." })).toBeVisible();
    expect(within(items[1]!).getByRole("button", { name: "Cancel invite" })).toBeVisible();
    expect(within(items[2]!).queryByRole("button")).toBeNull();
  });

  it("revokes a link and refreshes the page", async () => {
    const fetchMock = mockFetch(204);
    const user = userEvent.setup();
    render(<CoachInvites links={links} />);

    await user.click(screen.getByRole("button", { name: "Revoke Erin E." }));

    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/coach-links/link-active/revoke",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("shows an error if revoking fails", async () => {
    mockFetch(500, { error: "Something went wrong" });
    const user = userEvent.setup();
    render(<CoachInvites links={links} />);

    await user.click(screen.getByRole("button", { name: "Revoke Erin E." }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't revoke");
    expect(refresh).not.toHaveBeenCalled();
  });
});

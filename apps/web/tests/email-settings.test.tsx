import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { EmailSettingsPage } from "../src/pages/EmailSettingsPage";

// --- Mocks ---

vi.mock("../src/lib/api", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/api")>("../src/lib/api");
  return {
    ...actual,
    api: {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
    },
    silentRefresh: vi.fn(),
  };
});

vi.mock("../src/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1", email: "user@test.com", name: "Test User", currency: "USD" },
    logout: vi.fn(),
  }),
}));

import { api } from "../src/lib/api";
const mockApi = api as {
  get: ReturnType<typeof vi.fn>;
  post: ReturnType<typeof vi.fn>;
  patch: ReturnType<typeof vi.fn>;
  delete: ReturnType<typeof vi.fn>;
};

// --- Fixtures ---

const MOCK_CONNECTION = {
  id: "conn-1",
  provider: "IMAP" as const,
  email: "finance@example.com",
  active: true,
  lastSyncAt: "2026-04-20T12:00:00Z",
  createdAt: "2026-04-15T10:00:00Z",
  scanRules: [
    {
      id: "rule-1",
      emailConnectionId: "conn-1",
      subjectFilter: "Payment receipt",
      active: true,
      createdAt: "2026-04-15T10:05:00Z",
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/settings/email"]}>
      <EmailSettingsPage />
    </MemoryRouter>
  );
}

// --- Tests ---

beforeEach(() => {
  vi.clearAllMocks();
});

describe("EmailSettingsPage", () => {
  describe("loading and empty state", () => {
    it("shows loading state initially", () => {
      mockApi.get.mockReturnValue(new Promise(() => {})); // never resolves
      renderPage();
      expect(screen.getByText("Loading connections...")).toBeInTheDocument();
    });

    it("shows empty state when no connections exist", async () => {
      mockApi.get.mockResolvedValueOnce({ data: { success: true, data: [] } });
      renderPage();
      await waitFor(() =>
        expect(screen.getByText(/No email connections yet/)).toBeInTheDocument()
      );
    });

    it("shows error message when fetch fails", async () => {
      mockApi.get.mockRejectedValueOnce(new Error("Network error"));
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Failed to load email connections")).toBeInTheDocument()
      );
    });
  });

  describe("connection list", () => {
    beforeEach(() => {
      mockApi.get.mockResolvedValueOnce({
        data: { success: true, data: [MOCK_CONNECTION] },
      });
    });

    it("renders connection email and provider", async () => {
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );
      expect(screen.getByText(/IMAP/)).toBeInTheDocument();
    });

    it("shows active indicator for active connection", async () => {
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );
      // Both the connection and scan rule have Disable buttons when active
      const disableButtons = screen.getAllByText("Disable");
      expect(disableButtons.length).toBeGreaterThanOrEqual(1);
    });

    it("shows last sync date", async () => {
      renderPage();
      await waitFor(() =>
        expect(screen.getByText(/Last sync:/)).toBeInTheDocument()
      );
    });

    it("renders scan rules for a connection", async () => {
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Payment receipt")).toBeInTheDocument()
      );
    });
  });

  describe("create connection form", () => {
    beforeEach(() => {
      mockApi.get.mockResolvedValueOnce({ data: { success: true, data: [] } });
    });

    it("shows form when 'Add connection' is clicked", async () => {
      const user = userEvent.setup();
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Add connection")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Add connection"));
      expect(screen.getByLabelText("Email address")).toBeInTheDocument();
      expect(screen.getByLabelText("IMAP host")).toBeInTheDocument();
      expect(screen.getByLabelText("Port")).toBeInTheDocument();
      expect(screen.getByLabelText(/Password/)).toBeInTheDocument();
    });

    it("validates required fields before submitting", async () => {
      const user = userEvent.setup();
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Add connection")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Add connection"));
      // Now there are two "Add connection" buttons — the page header one is hidden, and the form submit one is visible
      const submitBtn = screen.getAllByRole("button", { name: "Add connection" });
      // Click the submit button (last one, inside the form)
      await user.click(submitBtn[submitBtn.length - 1]);

      await waitFor(() =>
        expect(screen.getByText("Email is required")).toBeInTheDocument()
      );
    });

    it("submits valid form and hides it", async () => {
      const user = userEvent.setup();
      const newConn = {
        ...MOCK_CONNECTION,
        id: "conn-2",
        email: "new@example.com",
        scanRules: [],
      };
      mockApi.post.mockResolvedValueOnce({
        data: { success: true, data: newConn },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Add connection")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Add connection"));

      await user.type(screen.getByLabelText("Email address"), "new@example.com");
      await user.type(screen.getByLabelText("IMAP host"), "imap.example.com");
      await user.type(screen.getByLabelText(/Password/), "secret123");

      await user.click(screen.getByRole("button", { name: "Add connection" }));

      await waitFor(() =>
        expect(screen.getByText("new@example.com")).toBeInTheDocument()
      );
      // Form should be hidden
      expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
    });

    it("hides form when cancel is clicked", async () => {
      const user = userEvent.setup();
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Add connection")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Add connection"));
      expect(screen.getByLabelText("Email address")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByLabelText("Email address")).not.toBeInTheDocument();
    });
  });

  describe("connection actions", () => {
    beforeEach(() => {
      mockApi.get.mockResolvedValueOnce({
        data: { success: true, data: [MOCK_CONNECTION] },
      });
    });

    it("tests connection and shows result", async () => {
      const user = userEvent.setup();
      mockApi.post.mockResolvedValueOnce({
        data: { success: true, data: { success: true, message: "Connection OK" } },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Test"));
      await waitFor(() =>
        expect(screen.getByText("Connection OK")).toBeInTheDocument()
      );
    });

    it("shows error when test fails", async () => {
      const user = userEvent.setup();
      mockApi.post.mockRejectedValueOnce(new Error("IMAP error"));

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Test"));
      await waitFor(() =>
        expect(screen.getByText("Connection test failed")).toBeInTheDocument()
      );
    });

    it("syncs connection and shows count", async () => {
      const user = userEvent.setup();
      mockApi.post.mockResolvedValueOnce({
        data: {
          success: true,
          data: { connectionId: "conn-1", emailsStored: 5, errors: [] },
        },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Sync now"));
      await waitFor(() =>
        expect(screen.getByText("Synced 5 email(s)")).toBeInTheDocument()
      );
    });

    it("toggles connection active state", async () => {
      const user = userEvent.setup();
      mockApi.patch.mockResolvedValueOnce({
        data: { success: true, data: { ...MOCK_CONNECTION, active: false } },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      // The first "Disable" is the connection toggle (not the scan rule one)
      const disableButtons = screen.getAllByText("Disable");
      await user.click(disableButtons[0]);
      await waitFor(() =>
        expect(mockApi.patch).toHaveBeenCalledWith(
          "/email-connections/conn-1",
          { active: false }
        )
      );
    });
  });

  describe("delete connection", () => {
    beforeEach(() => {
      mockApi.get.mockResolvedValueOnce({
        data: { success: true, data: [MOCK_CONNECTION] },
      });
    });

    it("shows confirmation before deleting", async () => {
      const user = userEvent.setup();
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Delete"));
      expect(screen.getByText(/Delete connection for/)).toBeInTheDocument();
      expect(screen.getByText("Confirm delete")).toBeInTheDocument();
    });

    it("cancels delete when cancel is clicked", async () => {
      const user = userEvent.setup();
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Delete"));
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByText("Confirm delete")).not.toBeInTheDocument();
    });

    it("deletes connection on confirm", async () => {
      const user = userEvent.setup();
      mockApi.delete.mockResolvedValueOnce({});

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("finance@example.com")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Delete"));
      await user.click(screen.getByText("Confirm delete"));

      await waitFor(() =>
        expect(screen.queryByText("finance@example.com")).not.toBeInTheDocument()
      );
      expect(mockApi.delete).toHaveBeenCalledWith("/email-connections/conn-1");
    });
  });

  describe("scan rules", () => {
    beforeEach(() => {
      mockApi.get.mockResolvedValueOnce({
        data: { success: true, data: [MOCK_CONNECTION] },
      });
    });

    it("shows add rule form when 'Add rule' is clicked", async () => {
      const user = userEvent.setup();
      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Payment receipt")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Add rule"));
      expect(screen.getByPlaceholderText(/Payment receipt/)).toBeInTheDocument();
    });

    it("creates a new scan rule", async () => {
      const user = userEvent.setup();
      const newRule = {
        id: "rule-2",
        emailConnectionId: "conn-1",
        subjectFilter: "Bank alert",
        active: true,
        createdAt: "2026-04-21T10:00:00Z",
      };
      mockApi.post.mockResolvedValueOnce({
        data: { success: true, data: newRule },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Add rule")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Add rule"));
      await user.type(screen.getByPlaceholderText(/Payment receipt/), "Bank alert");
      await user.click(screen.getByRole("button", { name: "Add" }));

      await waitFor(() =>
        expect(screen.getByText("Bank alert")).toBeInTheDocument()
      );
    });

    it("toggles a scan rule's active state", async () => {
      const user = userEvent.setup();
      mockApi.patch.mockResolvedValueOnce({
        data: {
          success: true,
          data: { ...MOCK_CONNECTION.scanRules[0], active: false },
        },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Payment receipt")).toBeInTheDocument()
      );

      // The rule row has a Disable button
      const ruleRow = screen.getByText("Payment receipt").closest("div")!;
      const disableBtn = within(ruleRow.parentElement!).getByRole("button", { name: "Disable" });
      await user.click(disableBtn);

      await waitFor(() =>
        expect(mockApi.patch).toHaveBeenCalledWith(
          "/email-connections/conn-1/scan-rules/rule-1",
          { active: false }
        )
      );
    });

    it("removes a scan rule", async () => {
      const user = userEvent.setup();
      mockApi.delete.mockResolvedValueOnce({});

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Payment receipt")).toBeInTheDocument()
      );

      await user.click(screen.getByText("Remove"));

      await waitFor(() =>
        expect(screen.queryByText("Payment receipt")).not.toBeInTheDocument()
      );
      expect(mockApi.delete).toHaveBeenCalledWith(
        "/email-connections/conn-1/scan-rules/rule-1"
      );
    });
  });

  describe("connection with no scan rules", () => {
    it("shows 'No scan rules yet' when connection has no rules", async () => {
      const connNoRules = { ...MOCK_CONNECTION, scanRules: [] };
      mockApi.get.mockResolvedValueOnce({
        data: { success: true, data: [connNoRules] },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText(/No scan rules yet/)).toBeInTheDocument()
      );
    });
  });

  describe("inactive connection", () => {
    it("shows Enable button for inactive connection", async () => {
      const inactiveConn = { ...MOCK_CONNECTION, active: false, lastSyncAt: null };
      mockApi.get.mockResolvedValueOnce({
        data: { success: true, data: [inactiveConn] },
      });

      renderPage();
      await waitFor(() =>
        expect(screen.getByText("Enable")).toBeInTheDocument()
      );
      expect(screen.getByText(/Never synced/)).toBeInTheDocument();
    });
  });
});

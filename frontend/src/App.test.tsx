import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import App from "./App";

describe("Foresight Phase 1 Shell", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders all 9 navigation sections and live health status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "ok",
          service: "foresight-api",
          database: "ok",
          phase: 1,
          ai_mode: "deterministic_core",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    render(<App />);

    expect(screen.getByRole("button", { name: "Overview" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submissions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mistake Intelligence" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Knowledge Map" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recommendations" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Revision" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "AI Mentor" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Integrations" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("Phase 1")).toBeInTheDocument();
      expect(screen.getByText("deterministic_core")).toBeInTheDocument();
    });
  });

  it("toggles dark/light theme and switches views without fake metrics", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Network offline"));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Backend Unreachable")).toBeInTheDocument();
    });

    const themeBtn = screen.getByRole("button", { name: /Switch to light mode/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Mistake Intelligence" }));
    expect(screen.getByText(/Scheduled for Phase 5–6/i)).toBeInTheDocument();
  });
});

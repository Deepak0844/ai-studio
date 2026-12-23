// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OwnTimesCard } from "@/app/(app)/settings/schedule/own-times-card";
import type { OwnTimes } from "@/server/db/post-checks";

afterEach(cleanup);

const yt = (blocks: OwnTimes["blocks"]): OwnTimes => ({ platform: "youtube", targetId: "UC1", name: "My Channel", blocks, lastBlock: null, suggestions: [] });

describe("own times card", () => {
  it("says when the first numbers come, per channel and account", () => {
    render(<OwnTimesCard items={[yt([]), { ...yt([]), platform: "instagram", targetId: "a1", name: "@me" }]} />);
    expect(screen.getByRole("heading", { name: "My Channel · YouTube" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "@me · Instagram" })).toBeTruthy();
    expect(screen.getAllByText("No checked posts yet. The first numbers come 24 hours after your next post.")).toHaveLength(2);
  });
  it("shows test progress and one row per scored block", () => {
    render(<OwnTimesCard items={[yt([{ hour: 18, count: 6, median: 1.2, views24: 140, views48: 260, status: "known" }, { hour: 8, count: 2, median: 0.8, views24: 90, views48: null, status: "early" }])]} />);
    expect(screen.getByText("Test: 9 am 2/5 · 1 pm 0/5 · 3 pm 0/5 · 1 am 0/5")).toBeTruthy();
    const rows = screen.getAllByRole("row").slice(1).map((r) => [...r.querySelectorAll("td")].map((c) => c.textContent));
    expect(rows).toEqual([["7:00 pm", "Known", "6", "140", "260", "1.2×"], ["9:00 am", "Early 2 of 5", "2", "90", "–", "0.8×"]]);
  });
  it("says so when nothing is connected", () => {
    render(<OwnTimesCard items={[]} />);
    expect(screen.getByText("Connect a YouTube channel or an Instagram account to start.")).toBeTruthy();
  });
});

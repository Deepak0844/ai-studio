// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SuggestedTimes } from "@/app/(app)/_shell/suggested-times";
import type { Suggestion } from "@/server/core/post-checks";

afterEach(cleanup);

const list: Suggestion[] = [
  { hour: 8, source: "test", count: 2, ratio: null, pick: true },
  { hour: 18, source: "own", count: 6, ratio: 2.1, pick: false },
  { hour: 20, source: "guess", count: 5, ratio: null, pick: false },
];

describe("suggested times", () => {
  it("shows each time with where it comes from and marks the suggested one", () => {
    render(<SuggestedTimes suggestions={list} platform="youtube" onPick={() => {}} />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "9:00 amsuggestedTest slot · 2 of 5",
      "7:00 pmFrom your 6 Shorts · 2.1× your usual",
      "9:00 pmGuess from similar Shorts",
    ]);
  });
  it("fills the box with the next slot on a tap and schedules nothing else", async () => {
    const onPick = vi.fn();
    render(<SuggestedTimes suggestions={list} platform="instagram" onPick={onPick} />);
    await userEvent.setup().click(screen.getAllByRole("button")[0]!);
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0]![0]).toMatch(/^\d{4}-\d{2}-\d{2}T09:00$/);
  });
  it("links to Settings when there is nothing to suggest", () => {
    render(<SuggestedTimes suggestions={[]} platform="youtube" onPick={() => {}} />);
    expect(screen.getByRole("link").textContent).toBe("No suggested times yet");
  });
});

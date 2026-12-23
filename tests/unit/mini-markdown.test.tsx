// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MiniMarkdown } from "@/ui/primitives/mini-markdown";
import { groupByShot } from "@/app/(app)/queue/film-look";

afterEach(cleanup);

describe("MiniMarkdown", () => {
  it("draws bold, code and bullets instead of showing the marks", () => {
    const { container } = render(<MiniMarkdown text={"**What changed**\n\n- **Opening:** the cable\n- ran `readcheck`"} />);
    expect(container.textContent).not.toContain("**");
    expect(container.textContent).not.toContain("`");
    expect(container.querySelectorAll("strong")).toHaveLength(2);
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("code")?.textContent).toBe("readcheck");
  });
  it("never reads the text as HTML", () => {
    const { container } = render(<MiniMarkdown text={"<img src=x onerror=alert(1)> **hi**"} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
  });
});

describe("groupByShot", () => {
  it("groups lines by their shot id and keeps the order", () => {
    const g = groupByShot(["s02: focus cut off", "s01: caliper flat", "s02: label hidden", "general note"]);
    expect(g).toEqual([
      { shot: "s02", lines: ["focus cut off", "label hidden"] },
      { shot: "s01", lines: ["caliper flat"] },
      { shot: "", lines: ["general note"] },
    ]);
  });
});

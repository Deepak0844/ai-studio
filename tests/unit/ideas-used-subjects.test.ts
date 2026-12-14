import { describe, expect, it } from "vitest";
import { coversSubject } from "@/server/core/ideas";

describe("coversSubject", () => {
  it("finds a used subject through plurals and joined words", () => {
    expect(coversSubject("Why do pressure cookers whistle?", "pressure cooker")).toBe(true);
    expect(coversSubject("How a borewell finds water", "bore well")).toBe(true);
  });
  it("leaves other subjects, and an empty one, alone", () => {
    expect(coversSubject("Why does a fridge hum?", "pressure cooker")).toBe(false);
    expect(coversSubject("Why does a fridge hum?", "")).toBe(false);
  });
});

import { expect, it } from "vitest";
import { LOOK_PICTURE } from "@/server/db/queue-data";

// A storyboard film has one test picture per shot: none past the ninth may drop off the approval card.
it("keeps every shot's picture, and only the look step's own names", () => {
  for (const n of [1, 9, 10, 24, 40]) expect(LOOK_PICTURE.test(`look-abcd1234-${n}.jpg`), String(n)).toBe(true);
  for (const bad of ["look-abcd1234-0.jpg", "look-abcd1234-05.jpg", "look-abcd1234-100.jpg", "../look-abcd1234-1.jpg"]) expect(LOOK_PICTURE.test(bad), bad).toBe(false);
});

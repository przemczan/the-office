import { expect, it } from "vitest";
import { OFFICE_ICON_FILES, OFFICE_LOGO_FILES } from "./index.ts";

/** The colour the icon's tile is filled with: Vite puts a file this small in its address. */
function tileColour(icon: string): string | undefined {
  return /fill='([^']+)'/.exec(decodeURIComponent(icon))?.[1];
}

it("gives a light tile for a light palette and a dark one for a dark palette", () => {
  // The colours of the supplied files.
  expect(tileColour(OFFICE_ICON_FILES.light)).toBe("#F4F4F2");
  expect(tileColour(OFFICE_ICON_FILES.dark)).toBe("#0A0A09");
});

it("gives the full logo's own file for each palette", () => {
  expect(OFFICE_LOGO_FILES.light).toContain("the-office-logo-light.svg");
  expect(OFFICE_LOGO_FILES.dark).toContain("the-office-logo-dark.svg");
});

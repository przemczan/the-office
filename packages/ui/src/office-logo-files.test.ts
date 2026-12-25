import { expect, it } from "vitest";
import { OFFICE_ICON_FILES, OFFICE_LOGO_FILES } from "./index.ts";

/** The colour the icon's body is filled with: Vite puts a file this small in its address. */
function bodyInk(icon: string): string | undefined {
  return /fill='([^']+)'/.exec(decodeURIComponent(icon))?.[1];
}

it("gives a dark building for a light palette and a light one for a dark palette", () => {
  // The inks of the supplied files.
  expect(bodyInk(OFFICE_ICON_FILES.light)).toBe("#0F0E0C");
  expect(bodyInk(OFFICE_ICON_FILES.dark)).toBe("#F7F6F3");
});

it("gives the full logo's own file for each palette", () => {
  expect(OFFICE_LOGO_FILES.light).toContain("the-office-logo-light.svg");
  expect(OFFICE_LOGO_FILES.dark).toContain("the-office-logo-dark.svg");
});

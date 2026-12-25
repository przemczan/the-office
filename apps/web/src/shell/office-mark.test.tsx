import { OFFICE_ICON_FILES, OFFICE_LOGO_FILES } from "@the-office/ui";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OfficeLogo, OfficeMark } from "./office-mark.tsx";

function drawn(image: ReactNode): HTMLImageElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(image);
  const shown = host.querySelector("img");
  if (!shown) throw new Error("No image is shown.");
  return shown;
}

function sizeOf(image: HTMLImageElement): { width: number; height: number } {
  return {
    width: Number(image.getAttribute("width")),
    height: Number(image.getAttribute("height")),
  };
}

describe("OfficeMark", () => {
  it.each(["light", "dark"] as const)("shows the %s icon file, decorative", (tone) => {
    const icon = drawn(<OfficeMark size={30} tone={tone} />);
    expect(icon.getAttribute("src")).toBe(OFFICE_ICON_FILES[tone]);
    expect(icon.getAttribute("alt")).toBe("");
  });

  it("is as tall as its size, at the file's proportions", () => {
    const { width, height } = sizeOf(drawn(<OfficeMark size={30} tone="light" />));
    expect(height).toBe(30);
    expect(width).toBeCloseTo((30 * 640) / 698);
  });
});

describe("OfficeLogo", () => {
  it.each(["light", "dark"] as const)("shows the %s logo file", (tone) => {
    const logo = drawn(<OfficeLogo size={30} tone={tone} />);
    expect(logo.getAttribute("src")).toBe(OFFICE_LOGO_FILES[tone]);
  });

  it("is decorative unless it is given a name", () => {
    expect(drawn(<OfficeLogo size={30} tone="light" />).getAttribute("alt")).toBe("");
    expect(drawn(<OfficeLogo size={30} tone="light" name="The Office" />).alt).toBe("The Office");
  });

  it("draws the building as large as the icon does, its own margin outside the layout", () => {
    const logo = drawn(<OfficeLogo size={30} tone="light" />);
    const { width, height } = sizeOf(logo);
    // The building's box is 131.54 of the file's 145 in height.
    expect((height * 131.54) / 145).toBeCloseTo(30);
    expect(width / height).toBeCloseTo(640 / 145);
    expect(height + 2 * Number.parseFloat(logo.style.marginTop)).toBeCloseTo(30, 1);
  });
});

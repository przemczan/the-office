import {
  SHELF_TOOL_LOOK_COLOURS,
  type ShelfToolLook,
  type ShelfToolLookColour,
} from "@the-office/contracts";

/**
 * The look the page has now, for `office.css` to hand to a tool. A design token read as a custom
 * property may still hold `color-mix(…)`, so each is read as the computed colour of an element.
 */
export function lookNow(): ShelfToolLook {
  const probe = document.createElement("span");
  document.body.append(probe);
  const colourOf = (token: ShelfToolLookColour): string => {
    probe.style.color = `var(--${token})`;
    return getComputedStyle(probe).color;
  };
  const colours = Object.fromEntries(
    SHELF_TOOL_LOOK_COLOURS.map((token) => [token, colourOf(token)]),
  ) as ShelfToolLook["colours"];
  probe.remove();
  return {
    base: document.documentElement.dataset["theme"] === "dark" ? "dark" : "light",
    colours,
  };
}

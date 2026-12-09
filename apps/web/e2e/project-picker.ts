import type { Locator } from "@playwright/test";

/**
 * Picks `name` in a window's Project picker: its tile when it shows one, else by typing it in
 * "Find a Project", as the e2e Office often holds more Projects than the picker shows as tiles.
 */
export async function chooseProject(window: Locator, name: string): Promise<void> {
  // The tile's label ends with the Project's whole name, after its mark: other files' Projects,
  // such as "Dashboard overview", are in the Office too.
  const tile = window
    .getByRole("radiogroup")
    .locator("label")
    .filter({ hasText: new RegExp(`${escaped(name)}$`) });
  if ((await tile.count()) > 0) {
    await tile.click();
    return;
  }
  const search = window.getByRole("combobox", { name: "Find a Project" });
  await search.fill(name);
  await search.press("Enter");
}

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

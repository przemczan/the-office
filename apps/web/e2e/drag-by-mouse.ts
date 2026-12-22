import type { Locator, Page } from "@playwright/test";

/** Drags the card by the mouse as a user does, in steps, and drops it where the pointer rests. */
export async function dragByMouse(page: Page, card: Locator, over: Locator): Promise<void> {
  // Both cards centred as a pair, away from the view's edges, which scroll it while a card is dragged.
  await over.evaluate(
    (element, movingElement) => {
      const scroller = document.querySelector(".shell-main");
      if (!scroller || !(movingElement instanceof Element)) return;
      const view = scroller.getBoundingClientRect();
      const first = element.getBoundingClientRect();
      const second = movingElement.getBoundingClientRect();
      const pairMiddle = (first.top + first.height / 2 + second.top + second.height / 2) / 2;
      scroller.scrollBy({ top: pairMiddle - (view.top + view.height / 2) });
    },
    await card.elementHandle(),
  );
  const from = await card.boundingBox();
  const to = await over.boundingBox();
  if (!from || !to) throw new Error("The cards aren't in view.");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2 + 18, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await page.mouse.up();
}

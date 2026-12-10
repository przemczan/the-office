import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
  type Answers,
} from "../../../shell/page.fixtures.tsx";
import { FilesSpacesCard, gbWords, uploadSizeLimitOf } from "./files-spaces-card.tsx";

afterEach(closePage);

const SAVED = { uploadSizeLimit: 5_000_000_000, binPeriodDays: 30 };

function answers(more: Answers = {}): Answers {
  return {
    "GET /api/settings/files-spaces": () => ({ status: 200, body: SAVED }),
    "PUT /api/settings/files-spaces": (body) => ({ status: 200, body }),
    ...more,
  };
}

async function shown(): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": FilesSpacesCard });
  await until(() => expect(page.querySelector("output")?.textContent).toBe("30 days"));
  return page;
}

function limitField(page: HTMLElement): HTMLInputElement {
  const field = page.querySelector<HTMLInputElement>("input[aria-label='Upload size limit in GB']");
  if (field === null) throw new Error("There is no Upload size limit field.");
  return field;
}

function typeLimit(page: HTMLElement, text: string): void {
  const field = limitField(page);
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  act(() => {
    setValue?.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function pressEnter(page: HTMLElement): void {
  act(() => {
    limitField(page).dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  });
}

describe("Settings › Office limits' Files spaces card", () => {
  it("shows the Upload size limit in GB and the Bin period, with their hints", async () => {
    stubService(answers());
    const page = await shown();

    expect(limitField(page).value).toBe("5");
    expect(page.textContent).toContain("Upload size limit");
    expect(page.textContent).toContain(
      "What is deleted in a Files space stays in its bin this long, then is deleted for good.",
    );
  });

  it("saves the Bin period at each step, sending both settings", async () => {
    const sent = stubService(answers());
    const page = await shown();

    act(() => buttonNamed(page, "Raise the Bin period")?.click());

    await until(() => expect(page.querySelector("output")?.textContent).toBe("31 days"));
    expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
      uploadSizeLimit: 5_000_000_000,
      binPeriodDays: 31,
    });
  });

  it("saves the Upload size limit typed in GB on Enter, as bytes", async () => {
    const sent = stubService(answers());
    const page = await shown();

    typeLimit(page, "2.5");
    pressEnter(page);

    await until(() =>
      expect(sent.find(({ request }) => request.startsWith("PUT"))?.body).toEqual({
        uploadSizeLimit: 2_500_000_000,
        binPeriodDays: 30,
      }),
    );
    await until(() => expect(limitField(page).value).toBe("2.5"));
  });

  it("holds a limit outside its range, saying so, and sends nothing", async () => {
    const sent = stubService(answers());
    const page = await shown();

    typeLimit(page, "81");
    pressEnter(page);

    await until(() =>
      expect(page.textContent).toContain("The Upload size limit is from 0.001 GB to 80 GB."),
    );
    expect(sent.some(({ request }) => request.startsWith("PUT"))).toBe(false);
  });

  it("shows the service's refusal under the card", async () => {
    stubService(
      answers({
        "PUT /api/settings/files-spaces": () => ({
          status: 400,
          body: { message: "The Bin period is a whole number of days from 1 to 365." },
        }),
      }),
    );
    const page = await shown();

    act(() => buttonNamed(page, "Lower the Bin period")?.click());

    await until(() =>
      expect(page.textContent).toContain("The Bin period is a whole number of days from 1 to 365."),
    );
  });
});

describe("the Upload size limit in GB", () => {
  it("reads bytes as GB without trailing zeros", () => {
    expect(gbWords(5_000_000_000)).toBe("5");
    expect(gbWords(1_000_000)).toBe("0.001");
    expect(gbWords(80_000_000_000)).toBe("80");
  });

  it("takes GB typed with a point or a comma, within the range", () => {
    expect(uploadSizeLimitOf("0,5")).toEqual({ bytes: 500_000_000 });
    expect(uploadSizeLimitOf("0.001")).toEqual({ bytes: 1_000_000 });
    expect(uploadSizeLimitOf("")).toHaveProperty("why");
    expect(uploadSizeLimitOf("lots")).toHaveProperty("why");
    expect(uploadSizeLimitOf("0.0001")).toHaveProperty("why");
  });
});

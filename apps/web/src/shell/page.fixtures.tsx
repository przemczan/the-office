import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  type AnyRouter,
} from "@tanstack/react-router";
import { useAppearance, type Palette } from "@the-office/ui";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";
import { ToastProvider } from "./toasts.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

export interface Answer {
  readonly status: number;
  readonly body?: unknown;
}

/** What the service answers, by method and path, given the request's JSON body. */
export type Answers = Record<string, (body: unknown) => Answer | Promise<Answer>>;

/** A request the page sent, by method and path, with its JSON body. */
export interface Sent {
  readonly request: string;
  readonly body: unknown;
}

let root: Root | undefined;

/**
 * Answers the page's requests as `answers` says, a request it doesn't name with 404, and records
 * each one sent.
 */
export function stubService(answers: Answers): Sent[] {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (input, init) => {
      const request = `${init?.method ?? "GET"} ${String(input)}`;
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      sent.push({ request, body });
      const answer = answers[request];
      if (answer === undefined) return Response.json({ message: "Not here." }, { status: 404 });
      const { status, body: answered } = await answer(body);
      return answered === undefined
        ? new Response(null, { status })
        : Response.json(answered, { status });
    }),
  );
  return sent;
}

/**
 * Opens `path` in a router of the pages given by path (`"/"` for home), each under the shell's
 * toasts, with a fresh query client.
 */
export async function openPage(
  path: string,
  pages: Readonly<Record<string, () => ReactNode>>,
): Promise<{
  readonly page: HTMLElement;
  readonly router: AnyRouter;
  readonly queryClient: QueryClient;
}> {
  // The toasts sit in the router, as the shell's do, so a notice can link to a page.
  const rootRoute = createRootRoute({
    component: () => (
      <ToastProvider>
        <Outlet />
      </ToastProvider>
    ),
  });
  const routes = Object.entries(pages).map(([pagePath, component]) =>
    createRoute({ getParentRoute: () => rootRoute, path: pagePath, component }),
  );
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    root = createRoot(page);
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return { page, router, queryClient };
}

/** Closes the page `openPage` opened and forgets the service's stub. */
export function closePage(): void {
  act(() => root?.unmount());
  root = undefined;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
}

/** Chooses this browser's palette, as the Theme menu does; every page open then shows it. */
export function choosePalette(palette: Palette): void {
  const host = document.createElement("div");
  const choiceRoot = createRoot(host);
  document.body.append(host);
  act(() => choiceRoot.render(<PaletteChoice palette={palette} />));
  act(() => host.querySelector("button")?.click());
  act(() => choiceRoot.unmount());
  host.remove();
}

function PaletteChoice({ palette }: { readonly palette: Palette }): ReactNode {
  const { choosePalette: choose } = useAppearance();
  return <button onClick={() => choose(palette)}>{palette}</button>;
}

/** An answer the test gives when it chooses, by `resolve`. */
export function heldAnswer<T = Answer>(): {
  readonly promise: Promise<T>;
  readonly resolve: (answer: T) => void;
} {
  let resolve!: (answer: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/** Lets the page answer until `check` holds. */
export async function until(check: () => void): Promise<void> {
  await vi.waitFor(async () => {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    check();
  });
}

/** Types into the field labelled `label`. */
export function typed(page: HTMLElement, label: string, text: string): void {
  const labelElement = [...page.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.replace("*", "").trim() === label,
  );
  const input = labelElement && document.getElementById(labelElement.htmlFor);
  if (!(input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement)) {
    throw new Error(`There is no field labelled ${label}.`);
  }
  const { prototype } = input instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement;
  const setValue = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  act(() => {
    setValue?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** The button whose accessible name is `name`: its label, else its text. */
export function buttonNamed(scope: ParentNode, name: string): HTMLButtonElement | undefined {
  return [...scope.querySelectorAll<HTMLButtonElement>("button")].find(
    (button) => (button.getAttribute("aria-label") ?? shownText(button)) === name,
  );
}

/** An element's text as shown, leaving out the styles the design system's controls carry. */
export function shownText(element: Element): string {
  // Read in place: jsdom can't clone every style the design system sets, such as a segment's.
  let shown = element.textContent ?? "";
  for (const style of element.querySelectorAll("style")) {
    shown = shown.replace(style.textContent ?? "", "");
  }
  return shown.trim();
}

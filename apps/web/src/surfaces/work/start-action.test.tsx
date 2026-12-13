import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { StartCheck, Task } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { taskQueries } from "../../api/work.ts";
import { ToastProvider } from "../../shell/toasts.tsx";
import { useStartActions } from "./start-action.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const TASK = {
  id: "6f1e2d3c-4b5a-4c7d-8e9f-0a1b2c3d4e5f",
  title: "Hosted test instances",
  projectId: "mobile",
  state: "ready",
  initiativeId: "3f0c2b1a-9d8e-4f7a-8b6c-5d4e3f2a1b0c",
  blockedBy: [],
  archivedAt: null,
} as unknown as Task;

const NOTHING: StartCheck = {
  refusals: [],
  waits: [],
  blockers: [],
  initiativeWaits: [],
  overlaps: [],
  usageEstimate: null,
  pastUsageCaps: null,
  pastLimits: null,
};

const BILLING = { kind: "initiative", id: "7a1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c", name: "Billing" };

const roots: Root[] = [];

function Labels({ task }: { readonly task: Task }): ReactNode {
  return (
    <ul>
      {useStartActions(task).map(({ key, label }) => (
        <li key={key}>{label}</li>
      ))}
    </ul>
  );
}

async function labelsWith(check: StartCheck): Promise<string[]> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  });
  queryClient.setQueryData(taskQueries.startCheck(TASK.id).queryKey, check);
  queryClient.setQueryData(taskQueries.queue().queryKey, []);
  queryClient.setQueryData(taskQueries.list().queryKey, []);
  queryClient.setQueryData(taskQueries.archived().queryKey, []);
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  roots.push(root);
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <Labels task={TASK} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
  return [...page.querySelectorAll("li")].map((item) => item.textContent);
}

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
});

describe("Start", () => {
  it("offers Start while nothing holds the Task", async () => {
    expect(await labelsWith(NOTHING)).toEqual(["Start"]);
  });

  it("offers only the queue while its Initiative waits for a record not yet Done", async () => {
    const held: StartCheck = {
      ...NOTHING,
      waits: ["Waits for the Initiative Billing"],
      initiativeWaits: [BILLING] as StartCheck["initiativeWaits"],
    };

    expect(await labelsWith(held)).toEqual(["Queue behind it"]);
  });

  it("counts what its Initiative waits for with its Overlaps, never offering to start anyway", async () => {
    const held: StartCheck = {
      ...NOTHING,
      initiativeWaits: [BILLING] as StartCheck["initiativeWaits"],
      overlaps: [{ taskId: "8b1c2b3a-9d8e-4f7a-8b6c-5d4e3f2a1b0c", title: "Rework the importer" }],
    };

    expect(await labelsWith(held)).toEqual(["Queue behind them"]);
  });
});

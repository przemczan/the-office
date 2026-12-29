import type {
  AndroidEmulatorOfDevice,
  ConnectedDevice,
  EmulatorTurnWaitsFor,
  Now,
  Project,
  ProjectDevice,
  Task,
} from "@the-office/contracts";
import { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerDeviceTransport, type RequestedDevice } from "../../api/device-relay.ts";
import { NEEDS_WEB_SERIAL, serialUsbTransport } from "../../api/device-transports/serial-usb.ts";
import {
  buttonNamed,
  closePage,
  openPage,
  shownText,
  stubService,
  until,
  type Answers,
} from "../../shell/page.fixtures.tsx";
import {
  ALLOW_USB_DEBUGGING,
  NEEDS_SECURE_CONTEXT,
  NEEDS_WEBUSB,
  PHONE_IN_USE,
  USB_DEBUGGING_HINT,
} from "../../shell/devices/android-usb/android-usb-words.ts";
import { closeEveryDeviceRelay } from "../../shell/devices/device-relays.ts";
import { KEEP_TAB_OPEN } from "../../shell/devices/device-words.ts";
import { BY_ANN } from "../../shell/user.fixtures.ts";
import { READY_WORKSTATION } from "../../shell/devices/emulator-workstation.fixtures.ts";
import { clockOf, momentWords } from "../../shell/time.ts";
import { deviceNoticeWords, disconnectedWhy, START_EMULATOR_ABOUT } from "./device-words.ts";
import { DevicesBlock } from "./devices-block.tsx";
import { WatchedEmulatorProvider } from "./watched-emulator.tsx";
import { PIPELINE_FOR_PUBLISHING_A_BRANCH } from "../../shell/pipelines/publishing-a-branch.fixtures.ts";

const TASK: Task = {
  id: "00000000-0000-4000-8000-000000000031",
  title: "Sign-in keeps the page",
  description: "Keep the query string.",
  projectId: "firmware",
  priority: "normal",
  tags: [],
  state: "in-progress",
  plan: "Keep the path.",
  pausedBy: null,
  engineStandIns: [],
  resumesAt: null,
  autoMode: false,
  ownAutoMode: null,
  autoModeFrom: "none",
  initiativePlanningThreadId: null,
  markedPlanned: false,
  hasPlanningThread: false,
  planConfirmed: true,
  filesToChange: [],
  estimatedTokens: null,
  definitionOfDone: ["Sign-in returns."],
  definitionOfDoneConfirmed: true,
  commitMessage: "Sign-in keeps the page\n\nKeep the query string.",
  commitMessageWritten: false,
  commitMessagePublishedAt: null,
  pipelineId: "full",
  proposedPipeline: null,
  blockedBy: [],
  originIdeaId: null,
  engineOverride: null,
  initiativeEngineOverride: null,
  peopleEngineSettings: [],
  initiativeId: null,
  madeFor: null,
  resolvesTaskId: null,
  targetBranch: null,
  publishBranch: null,
  routineRun: null,
  fromTry: null,
  projectMoves: [],
  createdBy: { kind: "user", user: null },
  createdAt: "2026-10-28T10:00:00.000Z",
  archivedAt: null,
  endedAt: null,
  pullRequestEnd: null,
  kind: "feature",
  causedBy: null,
  foundInVersion: null,
  foundWhileWorkingOn: null,
  dropReason: null,
};

const PROJECT: Project = {
  id: "firmware",
  name: "Admin panel",
  path: "/projects/admin-panel",
  baseBranch: "main",
  mark: { label: "AP", colour: "teal" },
  installCommand: "npm ci",
  commands: [],
  installInputs: ["package-lock.json"],
  publishingMode: "merge",
  defaultPipeline: "full",
  icon: { light: null, dark: null },
  logo: { light: null, dark: null },
  repositoryUrl: null,
  beforePublishingCommand: "",
  afterPublishingCommand: "",
  deleteMergedBranches: false,
  askWhenNotReportedMet: true,
  environment: { set: [], unset: [], prependPath: [] },
  useProjectSkills: true,
  projectSkillsOff: [],
  engine: {
    default: null,
    force: null,
    people: [],
    standIns: { useOwnList: false, engineIds: [] },
  },
  runEnvironment: "on",
  features: {
    "connected-devices": true,
    "test-targets": true,
    "github-issues": true,
    "run-environment": true,
    actions: true,
  },
  androidVersion: null,
  projectLimit: 1,
  addedAt: "2026-11-01T10:00:00.000Z",
  codeHost: null,
  kindDefaultPipelines: { feature: null, bug: null, chore: null },
  defaultPipelineOfKind: { feature: "full", bug: "full", chore: "full" },
  pipelineForPublishingABranch: PIPELINE_FOR_PUBLISHING_A_BRANCH,
  projectSpace: null,
  issueSettings: {
    autoImportLabel: null,
    closeOnDone: true,
    commentOnStartAndDone: false,
    closeOnDrop: false,
  },
  ciFailureSettings: { createTasks: false, autoMode: false },
};

const PHONE: ConnectedDevice = {
  id: "00000000-0000-4000-8000-0000000000d1",
  taskId: TASK.id,
  projectDeviceId: null,
  kind: "android-usb",
  name: "Pixel 8",
  state: "connected",
  disconnectedBecause: null,
  disconnectedBy: null,
  problem: null,
  endpoint: "127.0.0.1:5555",
  rfc2217Url: null,
  baudRate: null,
  roundTripMs: null,
  notices: [],
  emulator: null,
  connectedBy: BY_ANN,
  connectedAt: "2026-11-20T09:30:00.000Z",
  disconnectedAt: null,
};

const BOARD: ConnectedDevice = {
  ...PHONE,
  id: "00000000-0000-4000-8000-0000000000d2",
  kind: "serial-usb",
  name: "Arduino Uno",
  state: "waiting-for-run-environment",
  endpoint: null,
};

const UNPLUGGED: ConnectedDevice = {
  ...PHONE,
  id: "00000000-0000-4000-8000-0000000000d3",
  name: "Old phone",
  state: "disconnected",
  disconnectedBecause: "by-user",
  disconnectedBy: BY_ANN,
  endpoint: null,
  disconnectedAt: "2026-11-20T10:00:00.000Z",
};

const FAILED: ConnectedDevice = {
  ...UNPLUGGED,
  id: "00000000-0000-4000-8000-0000000000d4",
  name: "ESP32",
  kind: "serial-usb",
  disconnectedBecause: "error",
  disconnectedBy: null,
  problem: "The helper ended.",
};

/** A socket that opens at once and is never written to by the service. */
class OpenSocket extends EventTarget {
  readyState = 0;
  binaryType = "blob";

  constructor() {
    super();
    queueMicrotask(() => {
      this.readyState = 1;
      this.dispatchEvent(new Event("open"));
    });
  }

  send(): void {}

  close(code?: number): void {
    this.readyState = 3;
    this.dispatchEvent(Object.assign(new Event("close"), { code: code ?? 1005 }));
  }
}

function answers(project: Project, devices: readonly ConnectedDevice[]): Answers {
  return {
    [`GET /api/projects/${project.id}`]: () => ({ status: 200, body: project }),
    [`GET /api/tasks/${TASK.id}/devices`]: () => ({ status: 200, body: { devices } }),
    [`POST /api/devices/${PHONE.id}/disconnect`]: () => ({
      status: 200,
      body: { ...PHONE, state: "disconnected", disconnectedBecause: "by-user" },
    }),
  };
}

function WatchableDevices(): ReactNode {
  return (
    <WatchedEmulatorProvider>
      <DevicesBlock task={TASK} />
    </WatchedEmulatorProvider>
  );
}

/** The Task page's tabs, whose Overview alone has the Devices section. */
function RecordTabs(): ReactNode {
  const [overview, setOverview] = useState(true);
  return (
    <WatchedEmulatorProvider>
      <button type="button" onClick={() => setOverview(!overview)}>
        Change tab
      </button>
      {overview && <DevicesBlock task={TASK} />}
    </WatchedEmulatorProvider>
  );
}

async function blockOf(): Promise<HTMLElement> {
  const { page } = await openPage("/", { "/": WatchableDevices });
  return page;
}

describe("the Devices section", () => {
  afterEach(closePage);

  it("isn't shown while the Project's Run environment is Off", async () => {
    const sent = stubService(answers({ ...PROJECT, runEnvironment: "off" }, [PHONE]));
    const page = await blockOf();

    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(`GET /api/projects/${PROJECT.id}`),
    );
    expect(page.querySelector('[aria-label="Devices"]')).toBeNull();
    expect(sent.map(({ request }) => request)).not.toContain(`GET /api/tasks/${TASK.id}/devices`);
  });

  it("isn't shown while the Project's Connected devices are switched off", async () => {
    const sent = stubService(
      answers({ ...PROJECT, features: { ...PROJECT.features, "connected-devices": false } }, [
        PHONE,
      ]),
    );
    const page = await blockOf();

    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(`GET /api/projects/${PROJECT.id}`),
    );
    expect(page.querySelector('[aria-label="Devices"]')).toBeNull();
    expect(sent.map(({ request }) => request)).not.toContain(`GET /api/tasks/${TASK.id}/devices`);
  });

  it("shows each device's kind, state, who connected it, and the Disconnected ones with why", async () => {
    stubService(answers(PROJECT, [PHONE, BOARD, UNPLUGGED, FAILED]));
    const page = await blockOf();

    await until(() => expect(page.querySelector('[aria-label="Pixel 8"]')).not.toBeNull());
    const phone = shownText(page.querySelector('[aria-label="Pixel 8"]')!);
    expect(phone).toContain("Android phone over USB");
    expect(phone).toContain("Connected");
    expect(phone).toContain("connected by Ann Lee");
    expect(phone).toContain("adb serial 127.0.0.1:5555");
    const board = shownText(page.querySelector('[aria-label="Arduino Uno"]')!);
    expect(board).toContain("Serial board over USB");
    expect(board).toContain("Waiting for the run environment");
    expect(shownText(page)).toContain("2 connected");

    expect(page.querySelector('[aria-label="Old phone"]')).toBeNull();
    act(() => buttonNamed(page, "Disconnected · 2")?.click());
    expect(shownText(page.querySelector('[aria-label="Old phone"]')!)).toContain("by Ann Lee");
    expect(shownText(page.querySelector('[aria-label="ESP32"]')!)).toContain(
      "error: The helper ended.",
    );
  });

  it("disconnects a device through its route", async () => {
    const sent = stubService(answers(PROJECT, [PHONE]));
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Disconnect")).toBeDefined());

    act(() => buttonNamed(page, "Disconnect")?.click());

    await until(() =>
      expect(sent.map(({ request }) => request)).toContain(
        `POST /api/devices/${PHONE.id}/disconnect`,
      ),
    );
    await until(() => expect(shownText(document.body)).toContain("Pixel 8 disconnected."));
  });

  it("offers an Android phone over USB, greyed with why in a browser without WebUSB", async () => {
    stubService(answers(PROJECT, []));
    const page = await blockOf();
    // The button is in the section's head, shown before the devices are read; the note isn't.
    await until(() => expect(shownText(page)).toContain(KEEP_TAB_OPEN));

    act(() => buttonNamed(page, "Connect a device")?.click());

    const why = window.isSecureContext === false ? NEEDS_SECURE_CONTEXT : NEEDS_WEBUSB;
    const option = buttonNamed(
      page.querySelector('[role="menu"]')!,
      `Android phone over USB${why}`,
    );
    expect(option?.disabled).toBe(true);
  });

  it("hints at USB debugging after the picker closes with no phone picked", async () => {
    const unregister = registerDeviceTransport({
      kind: "android-usb",
      request: () => Promise.resolve(undefined),
    });
    try {
      stubService(answers(PROJECT, []));
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());

      act(() => buttonNamed(page, "Connect a device")?.click());
      act(() => buttonNamed(page, "Android phone over USB")?.click());

      await until(() => expect(shownText(page)).toContain(USB_DEBUGGING_HINT));
    } finally {
      unregister();
    }
  });

  it("shows why the browser couldn't open the phone as the refusal", async () => {
    const unregister = registerDeviceTransport({
      kind: "android-usb",
      request: () => Promise.reject(new Error(PHONE_IN_USE)),
    });
    try {
      const sent = stubService(answers(PROJECT, []));
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());

      act(() => buttonNamed(page, "Connect a device")?.click());
      act(() => buttonNamed(page, "Android phone over USB")?.click());

      await until(() => expect(shownText(page)).toContain("The device wasn't connected"));
      expect(shownText(page)).toContain(PHONE_IN_USE);
      expect(sent.map(({ request }) => request)).not.toContain(
        `POST /api/tasks/${TASK.id}/devices`,
      );
    } finally {
      unregister();
    }
  });

  it("shows on the phone's row what it asks the user, while it asks", async () => {
    vi.stubGlobal("WebSocket", OpenSocket);
    let tell: ((notice: string | undefined) => void) | undefined;
    const phone: RequestedDevice = {
      name: "Pixel 8",
      deviceKey: "usb:18d1:4ee7:serial",
      attach: () => ({ opened: () => {}, received: () => {}, closed: () => {}, end: () => {} }),
      onUnplugged: () => () => {},
      onNotice: (listener) => {
        tell = listener;
        return () => (tell = undefined);
      },
    };
    const unregister = registerDeviceTransport({
      kind: "android-usb",
      request: () => Promise.resolve(phone),
    });
    try {
      stubService({
        ...answers(PROJECT, [PHONE]),
        [`POST /api/tasks/${TASK.id}/devices`]: () => ({ status: 201, body: PHONE }),
      });
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());

      act(() => buttonNamed(page, "Connect a device")?.click());
      act(() => buttonNamed(page, "Android phone over USB")?.click());
      await until(() => expect(tell).toBeDefined());

      act(() => tell?.(ALLOW_USB_DEBUGGING));
      const row = (): string => shownText(page.querySelector('[aria-label="Pixel 8"]')!);
      expect(row()).toContain(ALLOW_USB_DEBUGGING);

      act(() => tell?.(undefined));
      expect(row()).not.toContain(ALLOW_USB_DEBUGGING);
    } finally {
      unregister();
      closeEveryDeviceRelay();
    }
  });

  it("offers each kind with a registered transport in the Connect menu", async () => {
    // A browser with WebUSB.
    Object.defineProperty(navigator, "usb", { value: new EventTarget(), configurable: true });
    const unregister = registerDeviceTransport({
      kind: "serial-usb",
      request: () => Promise.resolve(undefined),
    });
    try {
      stubService(withWorkstation(answers(PROJECT, []), null));
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());

      act(() => buttonNamed(page, "Connect a device")?.click());
      await until(() => expect(shownText(page)).toContain(START_EMULATOR_ABOUT));

      const menu = page.querySelector('[role="menu"]');
      expect(menu === null ? [] : [...menu.querySelectorAll("button")].map(shownText)).toEqual([
        "Android phone over USB",
        "Serial board over USB",
        "Pair over wireless debugging",
        `Start an Android emulator${START_EMULATOR_ABOUT}`,
      ]);
    } finally {
      unregister();
      Reflect.deleteProperty(navigator, "usb");
    }
  });

  it("greys the serial board's choice, saying why, in a browser without Web Serial", async () => {
    const unregister = registerDeviceTransport(serialUsbTransport(undefined, () => true));
    try {
      stubService(answers(PROJECT, []));
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());

      act(() => buttonNamed(page, "Connect a device")?.click());

      const choice = buttonNamed(
        page.querySelector('[role="menu"]')!,
        `Serial board over USB${NEEDS_WEB_SERIAL}`,
      );
      expect(choice?.disabled).toBe(true);
    } finally {
      unregister();
    }
  });

  it("shows a serial board's path, RFC 2217 address, baud and round trip once Connected", async () => {
    stubService(
      answers(PROJECT, [
        {
          ...BOARD,
          state: "connected",
          endpoint: "/dev/ttyACM0",
          rfc2217Url: "rfc2217://127.0.0.1:2217",
          baudRate: 115_200,
          roundTripMs: 40,
        },
      ]),
    );
    const page = await blockOf();

    await until(() => expect(page.querySelector('[aria-label="Arduino Uno"]')).not.toBeNull());
    const board = page.querySelector('[aria-label="Arduino Uno"]')!;
    expect([...board.querySelectorAll("code")].map((code) => code.textContent)).toEqual([
      "/dev/ttyACM0",
      "rfc2217://127.0.0.1:2217",
    ]);
    expect(shownText(board)).toContain("115200 baud · round trip 40 ms");
  });

  it("shows only the path of a serial board without an RFC 2217 address", async () => {
    stubService(answers(PROJECT, [{ ...BOARD, state: "connected", endpoint: "/dev/ttyACM0" }]));
    const page = await blockOf();

    await until(() => expect(page.querySelector('[aria-label="Arduino Uno"]')).not.toBeNull());
    const board = page.querySelector('[aria-label="Arduino Uno"]')!;
    expect([...board.querySelectorAll("code")].map((code) => code.textContent)).toEqual([
      "/dev/ttyACM0",
    ]);
  });

  it("says each of a serial board's notices in words", async () => {
    stubService(
      answers(PROJECT, [
        {
          ...BOARD,
          state: "connected",
          endpoint: "/dev/ttyACM0",
          baudRate: 115_200,
          roundTripMs: 320,
          notices: [
            "slow-round-trip",
            "no-answer-after-reset",
            "touch-1200",
            "esptool-sync-no-answer",
            "no-upload-tool",
            "port-busy",
          ],
        },
      ]),
    );
    const page = await blockOf();

    await until(() => expect(page.querySelector('[aria-label="Arduino Uno"]')).not.toBeNull());
    const notices = [
      ...page.querySelectorAll('[aria-label="What to know about Arduino Uno"] li'),
    ].map((notice) => [notice.getAttribute("data-tone"), shownText(notice)]);
    expect(notices).toEqual([
      ["warning", "Uploads will be slow: each step waits 320 ms for the round trip."],
      [
        "warning",
        "The board didn't answer after its reset; its bootloader may not wait for the 320 ms round trip. Press its reset button as the upload starts.",
      ],
      [
        "warning",
        "This board resets into a new USB device to upload (1200-baud touch, as Leonardo and Micro do); that isn't carried through the browser.",
      ],
      [
        "warning",
        "esptool's automatic reset isn't carried on this port. Hold BOOT, tap reset, and upload with --before no_reset.",
      ],
      [
        "info",
        "Neither avrdude nor arduino-cli is in the run environment's image; add the Project's upload tool to .devcontainer.",
      ],
      [
        "warning",
        "The board is busy: one tool at a time can have it open, at /dev/ttyACM0. Close the other one first.",
      ],
    ]);
  });

  it("points esptool and the busy board at the RFC 2217 address when the board has one", () => {
    const board = {
      roundTripMs: 40,
      endpoint: "/dev/ttyACM0",
      rfc2217Url: "rfc2217://127.0.0.1:2217",
    };

    expect(deviceNoticeWords("esptool-sync-no-answer", board)).toBe(
      "Use --port rfc2217://127.0.0.1:2217 for esptool's automatic reset, or hold BOOT, tap reset and upload with --before no_reset.",
    );
    expect(deviceNoticeWords("port-busy", board)).toBe(
      "The board is busy: one tool at a time can have it open, at /dev/ttyACM0 or at rfc2217://127.0.0.1:2217. Close the other one first.",
    );
    expect(deviceNoticeWords("port-busy", { ...board, endpoint: null, rfc2217Url: null })).toBe(
      "The board is busy: one tool at a time can have it open. Close the other one first.",
    );
  });

  it("leaves the round trip out of a notice's words until it is measured", () => {
    expect(
      deviceNoticeWords("slow-round-trip", {
        roundTripMs: null,
        endpoint: null,
        rfc2217Url: null,
      }),
    ).toBe("Uploads will be slow: each step waits for the round trip.");
  });

  it("names the other Task, linked, when the device is connected there, and lets it go", async () => {
    let released = 0;
    const unregister = registerDeviceTransport({
      kind: "android-usb",
      request: () =>
        Promise.resolve({
          name: "Pixel 8",
          deviceKey: "18d1:4ee7:serial",
          attach: () => ({ opened: () => {}, received: () => {}, closed: () => {}, end: () => {} }),
          release: () => (released += 1),
          onUnplugged: () => () => {},
        }),
    });
    try {
      const sent = stubService({
        ...answers(PROJECT, []),
        [`POST /api/tasks/${TASK.id}/devices`]: () => ({
          status: 409,
          body: {
            statusCode: 409,
            message: "Pixel 8 is connected to Flash the bootloader.",
            reasons: ["Pixel 8 is connected to Flash the bootloader."],
            otherTask: { id: "other-task", title: "Flash the bootloader" },
          },
        }),
      });
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());

      act(() => buttonNamed(page, "Connect a device")?.click());
      act(() => buttonNamed(page, "Android phone over USB")?.click());

      await until(() => expect(shownText(page)).toContain("The device wasn't connected"));
      expect(
        sent.find(({ request }) => request === `POST /api/tasks/${TASK.id}/devices`)?.body,
      ).toEqual({ kind: "android-usb", name: "Pixel 8", deviceKey: "18d1:4ee7:serial" });
      expect(shownText(page)).toContain(
        "Pixel 8 is connected to Flash the bootloader. Disconnect it there first.",
      );
      expect(page.querySelector('a[href="/tasks/other-task"]')?.textContent).toBe(
        "Flash the bootloader",
      );
      expect(released).toBe(1);
    } finally {
      unregister();
    }
  });
});

const LENT_PHONE: ProjectDevice = {
  id: "00000000-0000-4000-8000-0000000000f1",
  projectId: PROJECT.id,
  kind: "android-wireless",
  deviceKey: "wireless:192.168.1.20",
  name: "Lab phone",
  address: "192.168.1.20",
  port: 37_099,
  state: "paired",
  inUseBy: null,
  pairingStep: null,
  pairingProblem: null,
  addedBy: BY_ANN,
  addedAt: "2026-11-20T09:00:00.000Z",
  lastUse: null,
};

const HELD_BOARD: ProjectDevice = {
  ...LENT_PHONE,
  id: "00000000-0000-4000-8000-0000000000f2",
  kind: "serial-usb",
  deviceKey: "serial:2341:0043:abc",
  name: "Bench Uno",
  address: null,
  port: null,
  state: "in-use",
  inUseBy: { kind: "task", taskId: "other-task", title: "Flash the bootloader" },
};

const USB_PHONE: ProjectDevice = {
  ...LENT_PHONE,
  id: "00000000-0000-4000-8000-0000000000f3",
  kind: "android-usb",
  deviceKey: "usb:18d1:4ee7:serial",
  name: "Desk Pixel",
  address: null,
  port: null,
  state: "over-usb",
};

const LEND_PATH = `POST /api/tasks/${TASK.id}/devices/lend`;

function withProjectDevices(answered: Answers, devices: readonly ProjectDevice[]): Answers {
  return {
    ...answered,
    [`GET /api/projects/${PROJECT.id}/devices`]: () => ({ status: 200, body: { devices } }),
  };
}

function useMenu(page: HTMLElement): HTMLElement {
  act(() => buttonNamed(page, "Use a Project device")?.click());
  const menu = page.querySelector<HTMLElement>('[role="menu"]');
  if (menu === null) throw new Error("Use a Project device opened no menu.");
  return menu;
}

function choiceNamed(menu: HTMLElement, name: string): HTMLButtonElement | undefined {
  return [...menu.querySelectorAll("button")].find((button) => shownText(button).startsWith(name));
}

describe("Use a Project device", () => {
  afterEach(closePage);

  it("lists the Project's devices with their kind and state, one in use elsewhere disabled", async () => {
    stubService(withProjectDevices(answers(PROJECT, []), [LENT_PHONE, HELD_BOARD]));
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Use a Project device")).toBeDefined());

    const menu = useMenu(page);
    await until(() => expect(choiceNamed(menu, "Lab phone")).toBeDefined());
    const phone = choiceNamed(menu, "Lab phone")!;
    expect(shownText(phone)).toContain("Android phone over wireless debugging");
    expect(shownText(phone)).toContain("Paired");
    expect(phone.disabled).toBe(false);
    const board = choiceNamed(page.querySelector('[role="menu"]')!, "Bench Uno")!;
    expect(board.disabled).toBe(true);
    expect(shownText(board)).toContain("In use by Flash the bootloader");
  });

  it("lends a phone over wireless debugging to the Task", async () => {
    const lent: ConnectedDevice = {
      ...PHONE,
      kind: "android-wireless",
      name: "Lab phone",
      state: "connecting",
      endpoint: "192.168.1.20:37099",
      projectDeviceId: LENT_PHONE.id,
    };
    const sent = stubService({
      ...withProjectDevices(answers(PROJECT, []), [LENT_PHONE]),
      [LEND_PATH]: () => ({ status: 201, body: lent }),
    });
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Use a Project device")).toBeDefined());

    let menu = useMenu(page);
    await until(() => {
      menu = page.querySelector<HTMLElement>('[role="menu"]')!;
      expect(choiceNamed(menu, "Lab phone")).toBeDefined();
    });
    act(() => choiceNamed(menu, "Lab phone")?.click());

    await until(() => expect(shownText(document.body)).toContain("Lab phone connected."));
    expect(sent.find(({ request }) => request === LEND_PATH)?.body).toEqual({
      projectDeviceId: LENT_PHONE.id,
    });
  });

  it("opens a device over USB this browser allowed before without its picker", async () => {
    vi.stubGlobal("WebSocket", OpenSocket);
    const request = vi.fn<() => Promise<RequestedDevice | undefined>>(() =>
      Promise.resolve(undefined),
    );
    const remembered = vi.fn<(deviceKey: string) => Promise<RequestedDevice | undefined>>(
      (deviceKey) =>
        Promise.resolve<RequestedDevice>({
          name: "Pixel 8",
          deviceKey,
          attach: () => ({ opened: () => {}, received: () => {}, closed: () => {}, end: () => {} }),
          onUnplugged: () => () => {},
        }),
    );
    const unregister = registerDeviceTransport({ kind: "android-usb", request, remembered });
    try {
      const lent: ConnectedDevice = {
        ...PHONE,
        name: "Desk Pixel",
        state: "connecting",
        endpoint: null,
        projectDeviceId: USB_PHONE.id,
      };
      const sent = stubService({
        ...withProjectDevices(answers(PROJECT, []), [USB_PHONE]),
        [LEND_PATH]: () => ({ status: 201, body: lent }),
      });
      const page = await blockOf();
      await until(() => expect(buttonNamed(page, "Use a Project device")).toBeDefined());

      let menu = useMenu(page);
      await until(() => {
        menu = page.querySelector<HTMLElement>('[role="menu"]')!;
        expect(choiceNamed(menu, "Desk Pixel")?.disabled).toBe(false);
      });
      act(() => choiceNamed(menu, "Desk Pixel")?.click());

      await until(() => expect(shownText(document.body)).toContain("Desk Pixel connected."));
      expect(remembered).toHaveBeenCalledWith("usb:18d1:4ee7:serial");
      expect(request).not.toHaveBeenCalled();
      expect(sent.map(({ request: sentRequest }) => sentRequest)).toContain(LEND_PATH);
    } finally {
      unregister();
      closeEveryDeviceRelay();
    }
  });

  it("says when the Project has no devices, with a way to add one", async () => {
    stubService(withProjectDevices(answers(PROJECT, []), []));
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Use a Project device")).toBeDefined());

    useMenu(page);
    await until(() =>
      expect(shownText(page.querySelector('[role="menu"]')!)).toContain(
        "Admin panel has no devices yet.",
      ),
    );
    expect(
      buttonNamed(page.querySelector('[role="menu"]')!, "Add one under Devices"),
    ).toBeDefined();
  });

  it("says where a lent device came from, and gives it back on Disconnect", async () => {
    const lent: ConnectedDevice = { ...PHONE, projectDeviceId: USB_PHONE.id };
    stubService({
      ...withProjectDevices(answers(PROJECT, [lent]), [USB_PHONE]),
      [`POST /api/devices/${PHONE.id}/disconnect`]: () => ({
        status: 200,
        body: { ...lent, state: "disconnected", disconnectedBecause: "by-user" },
      }),
    });
    const page = await blockOf();
    await until(() => expect(page.querySelector('[aria-label="Pixel 8"]')).not.toBeNull());

    const from = [...page.querySelectorAll("a")].find(
      (link) => link.textContent === "From Admin panel's devices",
    );
    expect(from?.getAttribute("href")).toBe(`/projects/${PROJECT.id}/devices`);

    act(() => buttonNamed(page, "Disconnect")?.click());
    await until(() =>
      expect(shownText(document.body)).toContain("Pixel 8 given back to Admin panel's devices."),
    );
  });
});

const EMULATOR: ConnectedDevice = {
  ...PHONE,
  id: "00000000-0000-4000-8000-0000000000e1",
  kind: "android-emulator",
  name: "API 37.2 · Google APIs",
  state: "starting",
  endpoint: null,
  emulator: { bootedAt: null, usedAt: null, shutsDownAt: null, turn: null, recordingSince: null },
};

function waitingFor(waitsFor: EmulatorTurnWaitsFor | null, place = 2): ConnectedDevice {
  return {
    ...EMULATOR,
    state: "waiting-for-turn",
    emulator: {
      bootedAt: null,
      usedAt: null,
      shutsDownAt: null,
      turn: { place, waitsFor },
      recordingSince: null,
    },
  };
}

function connectedEmulator(times: Partial<AndroidEmulatorOfDevice>): ConnectedDevice {
  return {
    ...EMULATOR,
    state: "connected",
    endpoint: "127.0.0.1:41873",
    emulator: {
      bootedAt: minutesFromNow(-30),
      usedAt: null,
      shutsDownAt: null,
      turn: null,
      recordingSince: null,
      ...times,
    },
  };
}

function minutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

async function emulatorRow(device: ConnectedDevice): Promise<HTMLElement> {
  stubService(answers(PROJECT, [device]));
  const page = await blockOf();
  const row = (): HTMLElement | null => page.querySelector(`[aria-label="${device.name}"]`);
  await until(() => expect(row()).not.toBeNull());
  return row()!;
}

const START_PATH = `POST /api/tasks/${TASK.id}/emulator`;

const NOW: Now = {
  needsYou: [],
  waitingForYou: [],
  running: [],
  queue: [],
  shaping: [],
  tokensToday: { input: 0, output: 0, cacheRead: 0, cacheCreation: 0 },
  desks: { inUse: 0, limit: 3 },
  usageWindows: [],
  fireAlarm: null,
};

function withWorkstation(
  answered: Answers,
  missing: string | null,
  fireAlarm: object | null = null,
): Answers {
  return {
    ...answered,
    "GET /api/android-emulators/workstation?projectId=firmware": () => ({
      status: 200,
      body: missing === null ? READY_WORKSTATION : { ...READY_WORKSTATION, version: null, missing },
    }),
    "GET /api/now": () => ({ status: 200, body: { ...NOW, fireAlarm } }),
  };
}

async function emulatorChoice(page: HTMLElement): Promise<HTMLButtonElement> {
  await until(() => expect(buttonNamed(page, "Connect a device")).toBeDefined());
  act(() => buttonNamed(page, "Connect a device")?.click());
  return choiceNamed(page.querySelector('[role="menu"]')!, "Start an Android emulator")!;
}

describe("the Android emulator", () => {
  afterEach(closePage);

  it("is the Connect menu's last choice, after a divider, reading the workstation only then", async () => {
    const sent = stubService(withWorkstation(answers(PROJECT, []), null));
    const page = await blockOf();
    await until(() => expect(shownText(page)).toContain(KEEP_TAB_OPEN));
    const requests = (): string[] => sent.map(({ request }) => request);
    expect(requests()).not.toContain("GET /api/android-emulators/workstation?projectId=firmware");

    const choice = await emulatorChoice(page);

    const menu = page.querySelector('[role="menu"]')!;
    expect(menu.lastElementChild).toBe(choice);
    expect(choice.previousElementSibling?.tagName).toBe("DIV");
    await until(() => expect(choice.disabled).toBe(false));
    expect(shownText(choice)).toBe(`Start an Android emulator${START_EMULATOR_ABOUT}`);
    expect(requests()).toContain("GET /api/android-emulators/workstation?projectId=firmware");
  });

  it.each([
    {
      why: "This Task has one.",
      answered: withWorkstation(answers(PROJECT, [EMULATOR]), null),
    },
    {
      why: "The fire alarm is on.",
      answered: withWorkstation(answers(PROJECT, []), null, {
        since: "2026-11-20T09:00:00.000Z",
        way: "asap",
        stopping: false,
        paused: [],
        goingOn: [],
        resumeTokens: 0,
      }),
    },
    {
      why: "No Android SDK was found on this workstation.",
      answered: withWorkstation(
        answers(PROJECT, []),
        "No Android SDK was found on this workstation. The Office looked at ANDROID_HOME, /opt/android-sdk and /usr/lib/android-sdk.",
      ),
    },
    {
      why: "The Android SDK at /opt/android-sdk.d has no emulator.",
      answered: withWorkstation(
        answers(PROJECT, []),
        'The Android SDK at /opt/android-sdk.d has no emulator. Install it with sdkmanager "emulator".',
      ),
    },
  ])("is greyed with why: $why", async ({ why, answered }) => {
    stubService(answered);
    const page = await blockOf();

    const choice = await emulatorChoice(page);

    await until(() => expect(shownText(choice)).toBe(`Start an Android emulator${why}`));
    expect(choice.disabled).toBe(true);
  });

  it("starts one and shows it Starting, first in the list, with no tab to keep open", async () => {
    let devices: ConnectedDevice[] = [];
    const sent = stubService({
      ...withWorkstation(answers(PROJECT, []), null),
      [`GET /api/tasks/${TASK.id}/devices`]: () => ({ status: 200, body: { devices } }),
      [START_PATH]: () => {
        devices = [EMULATOR];
        return { status: 201, body: EMULATOR };
      },
    });
    const page = await blockOf();
    const choice = await emulatorChoice(page);
    await until(() => expect(choice.disabled).toBe(false));

    act(() => choice.click());

    await until(() => expect(shownText(page)).toContain("Android emulator starting"));
    const row = shownText(page.querySelector(`[aria-label="${EMULATOR.name}"]`)!);
    expect(row).toContain("Android emulator");
    expect(row).toContain("Android is booting, which takes about a minute.");
    expect(row).toContain("started by Ann Lee");
    expect(shownText(page)).not.toContain(KEEP_TAB_OPEN);
    expect(sent.map(({ request }) => request)).toContain(START_PATH);
  });

  it("says why a start is refused, whole", async () => {
    const why = "Connected devices are switched off for this Project.";
    stubService({
      ...withWorkstation(answers(PROJECT, []), null),
      [START_PATH]: () => ({
        status: 409,
        body: { statusCode: 409, message: why, reasons: [why], otherTask: null },
      }),
    });
    const page = await blockOf();
    const choice = await emulatorChoice(page);
    await until(() => expect(choice.disabled).toBe(false));

    act(() => choice.click());

    await until(() => expect(shownText(page)).toContain("The Android emulator wasn't started"));
    expect(shownText(page)).toContain(why);
  });

  it("waits in line, naming the Tasks that hold the emulators, linked, and where the limit is", async () => {
    const row = await emulatorRow(
      waitingFor({
        kind: "emulators",
        tasks: [
          { id: "one", title: "Sign in with a fingerprint" },
          { id: "two", title: "Dark theme" },
        ],
      }),
    );

    expect(shownText(row)).toContain("Waiting for a turn");
    expect(shownText(row)).toContain(
      "2nd in line. In use by Sign in with a fingerprint and Dark theme.",
    );
    expect(shownText(row)).toContain("asked for by Ann Lee");
    const links = [...row.querySelectorAll("a")].map((link) => [
      link.textContent,
      link.getAttribute("href"),
    ]);
    expect(links).toEqual([
      ["Sign in with a fingerprint", "/tasks/one"],
      ["Dark theme", "/tasks/two"],
      ["Android emulators at once", "/settings/office-limits?tab=at-once"],
    ]);
    expect(shownText(document.body)).toContain("Android emulator 2nd in line");
  });

  it.each([
    {
      waitsFor: { kind: "memory", neededGb: 6, freeGb: 3.2 } as const,
      words: "Waiting for memory: it needs 6 GB free, and 3.2 GB is.",
    },
    {
      waitsFor: { kind: "disk", neededGb: 8, freeGb: 5 } as const,
      words: "Waiting for disk: it needs 8 GB free, and 5 GB is.",
    },
    { waitsFor: { kind: "all-clear" } as const, words: "Waits for the all clear." },
    { waitsFor: null, words: "2nd in line." },
  ])("says what its turn waits for: $words", async ({ waitsFor, words }) => {
    const row = await emulatorRow(waitingFor(waitsFor));

    expect(shownText(row)).toContain(words);
    expect(shownText(row)).not.toContain("Android emulators at once");
  });

  it("leaves the line without asking", async () => {
    const waiting = waitingFor(null, 1);
    const sent = stubService({
      ...answers(PROJECT, [waiting]),
      [`POST /api/tasks/${TASK.id}/emulator/shut-down`]: () => ({
        status: 200,
        body: { ...waiting, state: "disconnected", disconnectedBecause: "by-user" },
      }),
    });
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Leave the line")).toBeDefined());
    expect(buttonNamed(page, "Shut down")).toBeUndefined();

    act(() => buttonNamed(page, "Leave the line")?.click());

    await until(() => expect(shownText(document.body)).toContain("Out of the line."));
    expect(sent.map(({ request }) => request)).toContain(
      `POST /api/tasks/${TASK.id}/emulator/shut-down`,
    );
  });

  it("says when it was last used, or that it wasn't yet", async () => {
    const usedAt = minutesFromNow(-11);
    const used = await emulatorRow(connectedEmulator({ usedAt, shutsDownAt: minutesFromNow(6) }));
    expect(shownText(used)).toContain(`adb serial 127.0.0.1:41873 · Used ${momentWords(usedAt)}`);
    expect(shownText(used)).not.toContain("Shuts down at");
    closePage();

    expect(shownText(await emulatorRow(connectedEmulator({})))).toContain("· Not used yet");
  });

  it("warns in its last 5 minutes unused", async () => {
    const shutsDownAt = minutesFromNow(4);
    const row = await emulatorRow(connectedEmulator({ shutsDownAt }));

    expect(shownText(row)).toContain(
      `Shuts down at ${clockOf(shutsDownAt)} unless a command uses it. Watching isn't use.`,
    );
  });

  it("says for how long it wasn't used, from its last use or Android's start", () => {
    const times = {
      bootedAt: "2026-11-20T09:00:00.000Z",
      shutsDownAt: null,
      turn: null,
      recordingSince: null,
    };
    const ended = {
      ...EMULATOR,
      disconnectedBecause: "not-used",
      disconnectedAt: "2026-11-20T09:25:20.000Z",
    } as const;
    const whyWhenUsed = (usedAt: string | null): string =>
      disconnectedWhy({ ...ended, emulator: { ...times, usedAt } }, () => "");

    expect(whyWhenUsed("2026-11-20T09:10:00.000Z")).toBe("not used for 15 minutes");
    expect(whyWhenUsed(null)).toBe("not used for 25 minutes");
  });

  it("puts its row first with its state's line, and shuts it down without asking", async () => {
    const connected: ConnectedDevice = {
      ...EMULATOR,
      state: "connected",
      endpoint: "127.0.0.1:41873",
    };
    const sent = stubService({
      ...answers(PROJECT, [BOARD, connected]),
      [`POST /api/tasks/${TASK.id}/emulator/shut-down`]: () => ({
        status: 200,
        body: { ...connected, state: "disconnected", disconnectedBecause: "by-user" },
      }),
    });
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Shut down")).toBeDefined());

    const rows = [...page.querySelectorAll('[aria-label="Devices connected"] > li')];
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      EMULATOR.name,
      "Arduino Uno",
    ]);
    expect(shownText(rows[0]!)).toContain("adb serial 127.0.0.1:41873");
    expect(shownText(page)).toContain("2 connected");
    expect(shownText(page)).toContain(KEEP_TAB_OPEN);

    act(() => buttonNamed(page, "Shut down")?.click());

    await until(() => expect(shownText(document.body)).toContain("Android emulator shut down."));
    expect(sent.map(({ request }) => request)).toContain(
      `POST /api/tasks/${TASK.id}/emulator/shut-down`,
    );
  });

  it("opens its screen under the row, and keeps both once it ends until the screen is hidden", async () => {
    vi.stubGlobal("WebSocket", OpenSocket);
    let emulator = connectedEmulator({});
    stubService({
      ...answers(PROJECT, []),
      [`GET /api/tasks/${TASK.id}/devices`]: () => ({ status: 200, body: { devices: [emulator] } }),
      [`POST /api/tasks/${TASK.id}/emulator/shut-down`]: () => ({ status: 200, body: emulator }),
    });
    const { page, queryClient } = await openPage("/", { "/": WatchableDevices });
    await until(() => expect(buttonNamed(page, "Watch the screen")).toBeDefined());

    act(() => buttonNamed(page, "Watch the screen")?.click());
    expect(shownText(page)).toContain("Waiting for the screen…");
    expect(shownText(page)).toContain("To watch only: the Agent's commands work it.");

    emulator = {
      ...emulator,
      state: "disconnected",
      disconnectedBecause: "not-used",
      disconnectedAt: minutesFromNow(0),
    };
    await act(() => queryClient.invalidateQueries());

    await until(() =>
      expect(shownText(page)).toContain("The emulator shut down, so its screen ended."),
    );
    expect(shownText(page)).toContain("not used for 30 minutes");
    expect(buttonNamed(page, "Shut down")).toBeUndefined();
    expect(shownText(page)).not.toContain("Disconnected · 1");

    act(() => buttonNamed(page, "Hide the screen")?.click());

    expect(shownText(page)).not.toContain("its screen ended");
    expect(shownText(page)).toContain("Disconnected · 1");
  });

  it("keeps its screen open while another of the record's tabs is shown", async () => {
    vi.stubGlobal("WebSocket", OpenSocket);
    stubService(answers(PROJECT, [connectedEmulator({})]));
    const { page } = await openPage("/", { "/": RecordTabs });
    await until(() => expect(buttonNamed(page, "Watch the screen")).toBeDefined());
    act(() => buttonNamed(page, "Watch the screen")?.click());

    act(() => buttonNamed(page, "Change tab")?.click());
    expect(buttonNamed(page, "Hide the screen")).toBeUndefined();
    act(() => buttonNamed(page, "Change tab")?.click());

    await until(() => expect(buttonNamed(page, "Hide the screen")).toBeDefined());
  });

  describe("its screen's connection", () => {
    let sockets: OpenSocket[];
    let visibility: DocumentVisibilityState;

    beforeEach(() => {
      sockets = [];
      visibility = "visible";
      vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
      vi.stubGlobal("createImageBitmap", () =>
        Promise.resolve({ width: 540, height: 1200, close: () => undefined }),
      );
      vi.stubGlobal(
        "WebSocket",
        class extends OpenSocket {
          static readonly OPEN = 1;

          constructor(url: string) {
            super();
            if (url.includes(EMULATOR.id)) sockets.push(this);
          }
        },
      );
    });

    afterEach(() => vi.restoreAllMocks());

    async function watchedRow(): Promise<HTMLElement> {
      const row = await emulatorRow(connectedEmulator({}));
      act(() => buttonNamed(row, "Watch the screen")?.click());
      expect(sockets).toHaveLength(1);
      const picture = Object.assign(new Event("message"), { data: new ArrayBuffer(8) });
      act(() => void sockets[0]?.dispatchEvent(picture));
      await until(() => expect(shownText(row)).toContain("Showing the screen as it changes."));
      return row;
    }

    function showTab(shown: DocumentVisibilityState): void {
      visibility = shown;
      act(() => void document.dispatchEvent(new Event("visibilitychange")));
    }

    it("closes while the page's tab is hidden, and waits for a new picture once it shows", async () => {
      const row = await watchedRow();

      showTab("hidden");
      expect(sockets.map(({ readyState }) => readyState)).toEqual([3]);

      showTab("visible");
      expect(sockets).toHaveLength(2);
      expect(shownText(row)).toContain("Waiting for the screen…");
      expect(shownText(row)).not.toContain("Showing the screen as it changes.");
    });

    it("says the screen stopped coming once it is lost", async () => {
      const row = await watchedRow();

      act(() => sockets[0]?.close(1013));

      expect(shownText(row)).toContain("The screen stopped coming. Trying again…");
    });
  });

  it("counts up beside the screen while an Agent records it", async () => {
    vi.stubGlobal("WebSocket", OpenSocket);
    const recordingSince = new Date(Date.now() - 12_500).toISOString();
    const page = await emulatorRow(connectedEmulator({ recordingSince }));

    act(() => buttonNamed(page, "Watch the screen")?.click());

    expect(shownText(document.body)).toMatch(/Recording, 0:1[2-4]/);
  });

  it.each(["starting", "waiting-for-turn"] as const)(
    "has no screen to watch while %s",
    async (state) => {
      const row = await emulatorRow({ ...EMULATOR, state });

      expect(buttonNamed(row, "Watch the screen")).toBeUndefined();
    },
  );

  it("says it runs on while the run environment doesn't, and who shut an earlier one down", async () => {
    stubService(
      answers(PROJECT, [
        { ...EMULATOR, state: "waiting-for-run-environment" },
        {
          ...EMULATOR,
          id: "00000000-0000-4000-8000-0000000000e2",
          name: "API 36 · Google APIs",
          state: "disconnected",
          disconnectedBecause: "by-user",
          disconnectedBy: BY_ANN,
          disconnectedAt: "2026-11-20T10:00:00.000Z",
        },
      ]),
    );
    const page = await blockOf();
    await until(() =>
      expect(shownText(page)).toContain(
        "Android is running. Commands reach it once the Task's run environment starts.",
      ),
    );

    act(() => buttonNamed(page, "Disconnected · 1")?.click());

    const ended = shownText(page.querySelector('[aria-label="API 36 · Google APIs"]')!);
    expect(ended).toContain("shut down by Ann Lee");
    expect(ended).toContain("started by Ann Lee");
  });

  it("names a person who started one and shut it down by their Role", async () => {
    const byDeveloper = { ...BY_ANN, person: "developer" };
    stubService(
      answers(PROJECT, [
        {
          ...EMULATOR,
          state: "disconnected",
          connectedBy: byDeveloper,
          disconnectedBecause: "by-user",
          disconnectedBy: byDeveloper,
          disconnectedAt: "2026-11-20T10:00:00.000Z",
        },
      ]),
    );
    const page = await blockOf();
    await until(() => expect(buttonNamed(page, "Disconnected · 1")).toBeDefined());

    act(() => buttonNamed(page, "Disconnected · 1")?.click());

    const ended = page.querySelector(`[aria-label="${EMULATOR.name}"]`)!;
    await until(() => expect(shownText(ended)).toMatch(/shut down by (the )?Developer/i));
    expect(shownText(ended)).not.toContain("Ann Lee");
  });
});

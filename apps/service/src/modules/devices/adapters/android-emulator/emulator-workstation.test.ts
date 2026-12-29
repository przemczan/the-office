import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  installedAndroidVersions,
  readEmulatorWorkstation,
  type EmulatorWorkstationPlaces,
} from "./emulator-workstation.js";

let root: string;
let sdk: string;
let kvm: string;
let programs: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "office-emulator-workstation-"));
  sdk = join(root, "sdk");
  kvm = join(root, "kvm");
  programs = join(root, "bin");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function file(path: string, text = "", mode = 0o644): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
  await chmod(path, mode);
}

const theEmulator = () => file(join(sdk, "emulator", "emulator"), "", 0o755);

async function image(
  platform: string,
  name: string,
  { apiLevel = platform.replace("android-", ""), tag = "Google APIs", processor = "x86_64" } = {},
): Promise<void> {
  const folder = join(sdk, "system-images", platform, name, processor);
  await file(join(folder, "system.img"));
  await file(
    join(folder, "source.properties"),
    `# written by sdkmanager\r\nAndroidVersion.ApiLevel=${apiLevel}\r\nSystemImage.TagDisplay=${tag}\r\n`,
  );
}

function places(change: Partial<EmulatorWorkstationPlaces> = {}): EmulatorWorkstationPlaces {
  return {
    officeInContainer: false,
    namedSdkFolders: [sdk],
    usualSdkFolders: [],
    kvm,
    programPath: `${join(root, "no-such-folder")}:${programs}`,
    processor: "x64",
    ...change,
  };
}

async function everything(): Promise<void> {
  await theEmulator();
  await image("android-37.2", "google_apis");
  await file(kvm, "", 0o666);
  await file(join(programs, "pasta"), "", 0o755);
  await file(join(programs, "nft"), "", 0o755);
}

const missing = async (change?: Partial<EmulatorWorkstationPlaces>) => {
  const { checks } = await readEmulatorWorkstation(places(change));
  return checks.find((check) => check.missing !== null)?.missing ?? undefined;
};

const NETWORK_TOOLS =
  "The emulator's guard needs pasta and nft. Install the passt and nftables packages.";

describe("what the workstation lacks for an Android emulator", () => {
  it("answers each thing found, and the versions, when nothing is missing", async () => {
    await everything();
    await file(join(sdk, "emulator", "source.properties"), "Pkg.Revision=37.2.4\n");

    expect(await readEmulatorWorkstation(places())).toEqual({
      checks: [
        { what: "sdk", found: sdk, missing: null },
        { what: "emulator", found: "37.2.4", missing: null },
        { what: "versions", found: "API 37.2 · Google APIs", missing: null },
        { what: "virtualization", found: kvm, missing: null },
        { what: "guard", found: "pasta and nft", missing: null },
      ],
      versions: [
        {
          name: "API 37.2 · Google APIs",
          platform: "android-37.2",
          image: "google_apis",
          processor: "x86_64",
          sdkFolder: sdk,
        },
      ],
    });
  });

  it("looks for the rest without an SDK, but for no emulator and no version in it", async () => {
    await file(kvm, "", 0o666);

    const { checks } = await readEmulatorWorkstation(places());
    expect(checks.slice(1)).toEqual([
      { what: "emulator", found: null, missing: null },
      { what: "versions", found: null, missing: null },
      { what: "virtualization", found: kvm, missing: null },
      { what: "guard", found: null, missing: NETWORK_TOOLS },
    ]);
  });

  it("says first that a Docker Compose install can't run one", async () => {
    await everything();

    expect(await missing({ officeInContainer: true })).toBe(
      "An Office installed with Docker Compose can't run an Android emulator yet.",
    );
  });

  it("says the first thing missing, in the spec's order", async () => {
    expect(await missing()).toBe(
      "No Android SDK was found on this workstation. The Office looked at ANDROID_HOME, /opt/android-sdk and /usr/lib/android-sdk.",
    );

    await mkdir(sdk);
    expect(await missing()).toBe(
      `The Android SDK at ${sdk} has no emulator. Install it with sdkmanager "emulator".`,
    );

    await theEmulator();
    expect(await missing()).toBe(
      `No Android version is installed at ${sdk}. Install a system image with sdkmanager.`,
    );

    await image("android-37.2", "google_apis");
    expect(await missing()).toBe(
      "This workstation can't run an emulator: /dev/kvm is missing. Turn on virtualization in its firmware, or pass /dev/kvm into the container or virtual machine The Office runs in.",
    );

    await file(kvm, "", 0o666);
    expect(await missing()).toBe(NETWORK_TOOLS);

    await file(join(programs, "pasta"), "", 0o755);
    expect(await missing()).toBe(NETWORK_TOOLS);

    await file(join(programs, "nft"), "", 0o755);
    expect(await missing()).toBeUndefined();
  });

  // Root may use a file whatever its mode.
  it.skipIf(process.getuid?.() === 0)(
    "says The Office's user may not use /dev/kvm, before the network tools",
    async () => {
      await everything();
      await chmod(kvm, 0o000);
      await rm(programs, { recursive: true });

      expect(await missing()).toBe(
        "The Office's user may not use /dev/kvm. Add it to the kvm group, then restart The Office.",
      );
    },
  );

  it("takes the first folder that exists: those named, then the usual ones", async () => {
    await everything();
    const notAFolder = join(root, "a-file");
    await file(notAFolder);
    const other = join(root, "other-sdk");
    await mkdir(other);

    expect(
      await missing({ namedSdkFolders: [join(root, "gone"), notAFolder], usualSdkFolders: [sdk] }),
    ).toBeUndefined();
    expect(await missing({ namedSdkFolders: [other, sdk] })).toBe(
      `The Android SDK at ${other} has no emulator. Install it with sdkmanager "emulator".`,
    );
  });
});

const names = async (processor = "x64") =>
  (await installedAndroidVersions(sdk, processor)).map(({ name }) => name);

describe("the installed Android versions", () => {
  it("puts the newest API level first, comparing its parts as numbers", async () => {
    for (const level of ["9", "37.2", "37.10"]) await image(`android-${level}`, "google_apis");

    expect(await names()).toEqual([
      "API 37.10 · Google APIs",
      "API 37.2 · Google APIs",
      "API 9 · Google APIs",
    ]);
  });

  it("prefers the Google APIs image of an API level", async () => {
    await image("android-37.2", "default", { tag: "Default" });
    await image("android-37.2", "google_apis_playstore", { tag: "Google Play" });
    await image("android-37.2", "google_apis_ps16k", { tag: "Google APIs 16 KB" });

    expect(await names()).toEqual([
      "API 37.2 · Google APIs 16 KB (google_apis_ps16k)",
      "API 37.2 · Google Play",
      "API 37.2 · Default",
    ]);
  });

  it("tells an extension and an image for 16 KB pages apart by their folders", async () => {
    await image("android-35", "google_apis");
    await image("android-35", "google_apis_ps16k");
    await image("android-35-ext15", "google_apis", { apiLevel: "35" });

    expect((await names()).toSorted()).toEqual([
      "API 35 · Google APIs",
      "API 35 · Google APIs (android-35-ext15)",
      "API 35 · Google APIs (google_apis_ps16k)",
    ]);
  });

  it("leaves out images for a watch, a TV or a car, and for another processor", async () => {
    for (const name of ["android-wear", "android-tv", "android-automotive", "google-tv"]) {
      await image("android-36", name);
    }
    await image("android-37", "google_apis", { processor: "arm64-v8a", tag: "For ARM" });
    await image("android-35", "google_apis");

    expect(await names()).toEqual(["API 35 · Google APIs"]);
    expect(await names("arm64")).toEqual(["API 37 · For ARM"]);
    expect(await names("riscv64")).toEqual([]);
  });

  it("leaves out a folder without its system image or its properties", async () => {
    await image("android-36", "google_apis");
    await rm(join(sdk, "system-images", "android-36", "google_apis", "x86_64", "system.img"));
    await file(join(sdk, "system-images", "android-35", "google_apis", "x86_64", "system.img"));

    expect(await names()).toEqual([]);
  });

  it("shows a version installed or removed at the next read", async () => {
    await image("android-35", "google_apis");
    expect(await names()).toEqual(["API 35 · Google APIs"]);

    await image("android-36", "google_apis");
    expect(await names()).toEqual(["API 36 · Google APIs", "API 35 · Google APIs"]);

    await rm(join(sdk, "system-images", "android-36"), { recursive: true });
    expect(await names()).toEqual(["API 35 · Google APIs"]);
  });
});

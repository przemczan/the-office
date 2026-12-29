import { constants } from "node:fs";
import { access, readdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import type { AndroidVersion, EmulatorWorkstation } from "../../domain/android-emulator.js";

/** Where the emulator's programs are looked for, and the only variable its start gets. */
export const PROGRAM_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

/** Where an SDK is looked for after `ANDROID_HOME` and `ANDROID_SDK_ROOT`. */
const USUAL_SDK_FOLDERS = ["/opt/android-sdk", "/usr/lib/android-sdk"] as const;

/** An image's folder for this workstation's processor, by Node's name for it. */
const PROCESSOR_FOLDERS: Readonly<Partial<Record<string, string>>> = {
  x64: "x86_64",
  arm64: "arm64-v8a",
};

/** The images for a phone, the one preferred first; those for a watch, a TV or a car aren't here. */
const PHONE_IMAGES = [
  "google_apis",
  "google_apis_playstore",
  "default",
  "google_atd",
  "aosp_atd",
] as const;
/** An image built for 16 KB memory pages, otherwise as its namesake. */
const LARGE_PAGES_SUFFIX = "_ps16k";

const NOT_IN_A_CONTAINER =
  "An Office installed with Docker Compose can't run an Android emulator yet.";
const NO_SDK =
  "No Android SDK was found on this workstation. The Office looked at ANDROID_HOME, /opt/android-sdk and /usr/lib/android-sdk.";
const NO_KVM =
  "This workstation can't run an emulator: /dev/kvm is missing. Turn on virtualization in its firmware, or pass /dev/kvm into the container or virtual machine The Office runs in.";
const KVM_REFUSED =
  "The Office's user may not use /dev/kvm. Add it to the kvm group, then restart The Office.";
const NO_NETWORK_TOOLS =
  "The emulator's guard needs pasta and nft. Install the passt and nftables packages.";

function noEmulatorAt(sdkFolder: string): string {
  return `The Android SDK at ${sdkFolder} has no emulator. Install it with sdkmanager "emulator".`;
}

function noVersionAt(sdkFolder: string): string {
  return `No Android version is installed at ${sdkFolder}. Install a system image with sdkmanager.`;
}

/** Where to look on the workstation; everything but the first two is its own unless a test says so. */
export interface EmulatorWorkstationPlaces {
  /** Whether The Office itself runs in a container, installed with Docker Compose. */
  readonly officeInContainer: boolean;
  /** What `ANDROID_HOME` and `ANDROID_SDK_ROOT` name, in that order. */
  readonly namedSdkFolders: readonly string[];
  readonly usualSdkFolders?: readonly string[];
  readonly kvm?: string;
  readonly programPath?: string;
  readonly processor?: string;
}

/** The newest version installed, or the first thing the workstation lacks, in the spec's order. */
export async function readEmulatorWorkstation({
  officeInContainer,
  namedSdkFolders,
  usualSdkFolders = USUAL_SDK_FOLDERS,
  kvm = "/dev/kvm",
  programPath = PROGRAM_PATH,
  processor = process.arch,
}: EmulatorWorkstationPlaces): Promise<EmulatorWorkstation> {
  if (officeInContainer) return { missing: NOT_IN_A_CONTAINER };
  const sdkFolder = await firstFolderOf([...namedSdkFolders, ...usualSdkFolders]);
  if (sdkFolder === undefined) return { missing: NO_SDK };
  if (!(await may(join(sdkFolder, "emulator", "emulator"), constants.X_OK))) {
    return { missing: noEmulatorAt(sdkFolder) };
  }
  const [version] = await installedAndroidVersions(sdkFolder, processor);
  if (version === undefined) return { missing: noVersionAt(sdkFolder) };
  if (!(await may(kvm, constants.F_OK))) return { missing: NO_KVM };
  if (!(await may(kvm, constants.R_OK | constants.W_OK))) return { missing: KVM_REFUSED };
  for (const program of ["pasta", "nft"]) {
    if (!(await isInstalled(program, programPath))) return { missing: NO_NETWORK_TOOLS };
  }
  return { version };
}

/** The versions for a phone and this processor in the SDK, the newest first. */
export async function installedAndroidVersions(
  sdkFolder: string,
  processor: string,
): Promise<readonly AndroidVersion[]> {
  const processorFolder = PROCESSOR_FOLDERS[processor];
  if (processorFolder === undefined) return [];
  const images = join(sdkFolder, "system-images");
  const found: { readonly version: AndroidVersion; readonly apiLevel: string }[] = [];
  for (const platform of await entriesOf(images)) {
    for (const image of await entriesOf(join(images, platform))) {
      if (preferenceOf(image) === -1) continue;
      const folder = join(images, platform, image, processorFolder);
      if (!(await may(join(folder, "system.img"), constants.R_OK))) continue;
      const properties = await propertiesOf(join(folder, "source.properties"));
      const apiLevel = properties.get("AndroidVersion.ApiLevel");
      if (apiLevel === undefined) continue;
      const imageName = properties.get("SystemImage.TagDisplay") ?? image;
      found.push({
        apiLevel,
        version: {
          name: `API ${apiLevel} · ${imageName}`,
          platform,
          image,
          processor: processorFolder,
          sdkFolder,
        },
      });
    }
  }
  return found
    .toSorted(
      (one, other) =>
        other.apiLevel.localeCompare(one.apiLevel, "en", { numeric: true }) ||
        preferenceOf(one.version.image) - preferenceOf(other.version.image) ||
        one.version.image.localeCompare(other.version.image, "en"),
    )
    .map(({ version }) => version);
}

/** The image's place among those for a phone; -1 for any other. */
function preferenceOf(image: string): number {
  const name = image.endsWith(LARGE_PAGES_SUFFIX)
    ? image.slice(0, -LARGE_PAGES_SUFFIX.length)
    : image;
  return PHONE_IMAGES.findIndex((phoneImage) => phoneImage === name);
}

async function propertiesOf(file: string): Promise<ReadonlyMap<string, string>> {
  const text = await readFile(file, "utf8").catch(() => "");
  return new Map(
    text.split(/\r?\n/).flatMap((line) => {
      const [, name, value] = /^([^#=]+)=(.+)$/.exec(line) ?? [];
      return name === undefined || value === undefined ? [] : [[name.trim(), value.trim()]];
    }),
  );
}

async function firstFolderOf(folders: readonly string[]): Promise<string | undefined> {
  for (const folder of folders) {
    const found = await stat(folder).catch(() => undefined);
    if (found?.isDirectory() === true) return folder;
  }
  return undefined;
}

async function entriesOf(folder: string): Promise<readonly string[]> {
  return readdir(folder).catch(() => []);
}

async function isInstalled(program: string, programPath: string): Promise<boolean> {
  for (const folder of programPath.split(":")) {
    if (await may(join(folder, program), constants.X_OK)) return true;
  }
  return false;
}

async function may(path: string, mode: number): Promise<boolean> {
  return access(path, mode).then(
    () => true,
    () => false,
  );
}

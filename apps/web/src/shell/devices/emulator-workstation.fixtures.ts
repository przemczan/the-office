import type { AndroidEmulatorWorkstation } from "@the-office/contracts";

/** A workstation of 18 GB with all an Android emulator needs and two versions installed. */
export const READY_WORKSTATION: AndroidEmulatorWorkstation = {
  version: "API 37.2 · Google APIs",
  missing: null,
  versions: ["API 37.2 · Google APIs", "API 36 · Google APIs"],
  checks: [
    { what: "sdk", found: "/opt/android-sdk", missing: null },
    { what: "emulator", found: "37.3.10", missing: null },
    { what: "versions", found: "API 37.2 · Google APIs, API 36 · Google APIs", missing: null },
    { what: "virtualization", found: "/dev/kvm", missing: null },
    { what: "guard", found: "pasta and nft", missing: null },
  ],
  memoryGb: 18,
};

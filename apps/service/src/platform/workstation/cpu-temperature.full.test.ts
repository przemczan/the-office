import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CpuTemperatureSensor } from "./cpu-temperature.js";

let sysfs: string;

beforeEach(async () => {
  sysfs = await mkdtemp(join(tmpdir(), "office-cpu-temperature-"));
});

afterEach(async () => {
  await rm(sysfs, { recursive: true, force: true });
});

/** Writes each file of a fake sysfs tree, by its path from the root. */
async function sysfsFiles(files: Record<string, string>): Promise<void> {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(sysfs, path)), { recursive: true });
    await writeFile(join(sysfs, path), `${text}\n`);
  }
}

describe("CpuTemperatureSensor", () => {
  it("reads an Intel CPU's package temperature, skipping other sensors", async () => {
    await sysfsFiles({
      "class/hwmon/hwmon0/name": "nvme",
      "class/hwmon/hwmon0/temp1_input": "40000",
      "class/hwmon/hwmon1/name": "coretemp",
      "class/hwmon/hwmon1/temp1_label": "Package id 0",
      "class/hwmon/hwmon1/temp1_input": "62000",
      "class/hwmon/hwmon1/temp2_label": "Core 0",
      "class/hwmon/hwmon1/temp2_input": "71000",
    });

    expect(new CpuTemperatureSensor(sysfs).celsius()).toBe(62);
  });

  it("reads an AMD CPU's Tctl", async () => {
    await sysfsFiles({
      "class/hwmon/hwmon2/name": "k10temp",
      "class/hwmon/hwmon2/temp1_label": "Tctl",
      "class/hwmon/hwmon2/temp1_input": "54250",
      "class/hwmon/hwmon2/temp3_label": "Tccd1",
      "class/hwmon/hwmon2/temp3_input": "58000",
    });

    expect(new CpuTemperatureSensor(sysfs).celsius()).toBe(54.25);
  });

  it("takes a CPU sensor's hottest reading when none is the package's", async () => {
    await sysfsFiles({
      "class/hwmon/hwmon0/name": "cpu_thermal",
      "class/hwmon/hwmon0/temp1_input": "48000",
      "class/hwmon/hwmon0/temp2_input": "51500",
    });

    expect(new CpuTemperatureSensor(sysfs).celsius()).toBe(51.5);
  });

  it("falls back to a CPU thermal zone where no hwmon sensor is the CPU's", async () => {
    await sysfsFiles({
      "class/hwmon/hwmon0/name": "acpitz",
      "class/hwmon/hwmon0/temp1_input": "30000",
      "class/thermal/thermal_zone0/type": "acpitz",
      "class/thermal/thermal_zone0/temp": "30000",
      "class/thermal/thermal_zone1/type": "x86_pkg_temp",
      "class/thermal/thermal_zone1/temp": "66000",
    });

    expect(new CpuTemperatureSensor(sysfs).celsius()).toBe(66);
  });

  it("gives none where the system reports no CPU temperature", async () => {
    expect(new CpuTemperatureSensor(sysfs).celsius()).toBeUndefined();
  });

  it("gives none for a reading that is no temperature", async () => {
    await sysfsFiles({
      "class/hwmon/hwmon0/name": "coretemp",
      "class/hwmon/hwmon0/temp1_label": "Package id 0",
      "class/hwmon/hwmon0/temp1_input": "-273000",
      "class/thermal/thermal_zone0/type": "cpu-thermal",
      "class/thermal/thermal_zone0/temp": "not a number",
    });

    expect(new CpuTemperatureSensor(sysfs).celsius()).toBeUndefined();
  });

  it("keeps reading the file it found, and looks again once it stops giving one", async () => {
    await sysfsFiles({
      "class/hwmon/hwmon0/name": "coretemp",
      "class/hwmon/hwmon0/temp1_label": "Package id 0",
      "class/hwmon/hwmon0/temp1_input": "60000",
    });
    const sensor = new CpuTemperatureSensor(sysfs);
    expect(sensor.celsius()).toBe(60);

    // A later read follows the kept file, not the sensor's name.
    await sysfsFiles({
      "class/hwmon/hwmon0/name": "renamed",
      "class/hwmon/hwmon0/temp1_input": "61000",
    });
    expect(sensor.celsius()).toBe(61);

    await rm(join(sysfs, "class/hwmon/hwmon0"), { recursive: true });
    await sysfsFiles({
      "class/hwmon/hwmon3/name": "k10temp",
      "class/hwmon/hwmon3/temp1_label": "Tdie",
      "class/hwmon/hwmon3/temp1_input": "70000",
    });
    expect(sensor.celsius()).toBe(70);
  });
});

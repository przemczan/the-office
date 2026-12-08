import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** hwmon drivers that report the CPU's own temperature (Intel, AMD, ARM boards). */
const CPU_SENSOR_NAMES = new Set([
  "coretemp",
  "k10temp",
  "zenpower",
  "cpu_thermal",
  "cpu-thermal",
  "soc_thermal",
]);

/** The labels of a sensor's whole-package reading, best first: Intel's, then AMD's. */
const PACKAGE_LABELS = ["Package id 0", "Tdie", "Tctl"];

/** A reading outside this range is a sensor's nonsense, not a temperature. */
const LOWEST_CELSIUS = 0;
const HIGHEST_CELSIUS = 150;

const MILLIDEGREES_A_DEGREE = 1000;

/**
 * The CPU's temperature as Linux's sysfs reports it: a CPU hwmon sensor's package reading (else
 * its hottest), else a CPU thermal zone. The files to read are found once and kept, and looked for
 * again only when they stop giving a temperature. Reading never throws.
 */
export class CpuTemperatureSensor {
  private sensorFiles: readonly string[] = [];

  constructor(private readonly sysfsRoot = "/sys") {}

  /** In °C, or undefined where the system reports none. */
  celsius(): number | undefined {
    const kept = hottestOf(this.sensorFiles);
    if (kept !== undefined) return kept;
    this.sensorFiles = this.findSensorFiles();
    return hottestOf(this.sensorFiles);
  }

  private findSensorFiles(): readonly string[] {
    const hwmon = this.hwmonSensorFiles();
    return hwmon.length > 0 ? hwmon : this.thermalZoneFiles();
  }

  private hwmonSensorFiles(): readonly string[] {
    const classFolder = join(this.sysfsRoot, "class", "hwmon");
    for (const device of numberedEntries(classFolder, "hwmon")) {
      const folder = join(classFolder, device);
      if (!CPU_SENSOR_NAMES.has(readText(join(folder, "name")) ?? "")) continue;
      const inputs = numberedEntries(folder, "temp").filter((entry) => entry.endsWith("_input"));
      if (inputs.length === 0) continue;
      const packageInput = packageInputOf(folder, inputs);
      return packageInput ? [packageInput] : inputs.map((input) => join(folder, input));
    }
    return [];
  }

  private thermalZoneFiles(): readonly string[] {
    const classFolder = join(this.sysfsRoot, "class", "thermal");
    for (const zone of numberedEntries(classFolder, "thermal_zone")) {
      const type = readText(join(classFolder, zone, "type"))?.toLowerCase() ?? "";
      if (type === "x86_pkg_temp" || type.includes("cpu")) return [join(classFolder, zone, "temp")];
    }
    return [];
  }
}

/** The input whose label is the package's, by the labels' order of preference. */
function packageInputOf(folder: string, inputs: readonly string[]): string | undefined {
  const labelled = inputs.map((input) => ({
    path: join(folder, input),
    label: readText(join(folder, input.replace(/_input$/, "_label"))),
  }));
  for (const label of PACKAGE_LABELS) {
    const match = labelled.find((input) => input.label === label);
    if (match) return match.path;
  }
  return undefined;
}

function hottestOf(files: readonly string[]): number | undefined {
  const readings = files.flatMap((file) => {
    const celsius = readCelsius(file);
    return celsius === undefined ? [] : [celsius];
  });
  return readings.length > 0 ? Math.max(...readings) : undefined;
}

function readCelsius(file: string): number | undefined {
  const millidegrees = Number(readText(file));
  if (!Number.isFinite(millidegrees)) return undefined;
  const celsius = millidegrees / MILLIDEGREES_A_DEGREE;
  return celsius > LOWEST_CELSIUS && celsius <= HIGHEST_CELSIUS ? celsius : undefined;
}

/** A folder's entries that start with the prefix, in their number's order (hwmon2 before hwmon10). */
function numberedEntries(folder: string, prefix: string): readonly string[] {
  return listFolder(folder)
    .filter((entry) => entry.startsWith(prefix))
    .toSorted((first, second) => first.localeCompare(second, "en", { numeric: true }));
}

function listFolder(folder: string): readonly string[] {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

function readText(file: string): string | undefined {
  try {
    return readFileSync(file, "utf8").trim();
  } catch {
    return undefined;
  }
}

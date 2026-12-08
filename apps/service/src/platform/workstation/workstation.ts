import {
  availableParallelism,
  cpus,
  freemem,
  loadavg,
  totalmem,
  uptime,
  type CpuInfo,
} from "node:os";
import { CpuTemperatureSensor } from "./cpu-temperature.js";

/**
 * The computer The Office runs on, as Node and Linux's sysfs report it: the one place the
 * workstation's figures come from, so a test gives its own and no result depends on the machine.
 */
export abstract class Workstation {
  abstract cpus(): readonly CpuInfo[];
  /** Logical cores the service may use, for when `cpus()` lists none (some containers). */
  abstract availableParallelism(): number;
  abstract totalMemoryBytes(): number;
  /** What can be given to programs without swapping (Linux's MemAvailable). */
  abstract availableMemoryBytes(): number;
  /** Over 1, 5 and 15 minutes; undefined where the operating system has none. */
  abstract loadAverage(): readonly [number, number, number] | undefined;
  abstract uptimeSeconds(): number;
  abstract officeMemoryBytes(): number;
  /** In °C; undefined where the system reports none (VMs, some containers, no sensors). */
  abstract cpuTemperatureCelsius(): number | undefined;
  /** A monotonic clock in ms, for how long since the last read, whatever the Schedule's time. */
  abstract monotonicMilliseconds(): number;
}

export class NodeWorkstation extends Workstation {
  private readonly cpuTemperature = new CpuTemperatureSensor();

  cpus(): readonly CpuInfo[] {
    return cpus();
  }

  availableParallelism(): number {
    return availableParallelism();
  }

  totalMemoryBytes(): number {
    return totalmem();
  }

  availableMemoryBytes(): number {
    return freemem();
  }

  loadAverage(): readonly [number, number, number] | undefined {
    const [oneMinute = 0, fiveMinutes = 0, fifteenMinutes = 0] = loadavg();
    return [oneMinute, fiveMinutes, fifteenMinutes];
  }

  uptimeSeconds(): number {
    return uptime();
  }

  officeMemoryBytes(): number {
    return process.memoryUsage.rss();
  }

  cpuTemperatureCelsius(): number | undefined {
    return this.cpuTemperature.celsius();
  }

  monotonicMilliseconds(): number {
    return performance.now();
  }
}

import {
  EMULATOR_SCREEN_ENDED_CLOSE_CODE,
  EMULATOR_SCREEN_LOST_MS,
  EMULATOR_SCREEN_STILL_MS,
} from "@the-office/contracts";
import type { WebSocket } from "ws";
import type { Schedule, Wait } from "../../../../platform/schedule/schedule.js";
import type { ScreenWatcher } from "../../application/emulator-screens.js";

/** "Try again later" (RFC 6455's registry), as the browser does. */
const TRY_AGAIN_CLOSE_CODE = 1013;
const NOTHING_CHANGED = new Uint8Array();

/**
 * One browser watching an emulator's screen, by `emulatorScreenPath`'s protocol: with one message on
 * its way at a time, a slow connection skips to the newest picture instead of falling behind.
 */
export class EmulatorScreenLink implements ScreenWatcher {
  private newest: Uint8Array | undefined;
  private unanswered = false;
  private closed = false;
  private wait: Wait | undefined;
  private leave: () => void = () => undefined;

  constructor(
    private readonly socket: WebSocket,
    private readonly schedule: Schedule,
  ) {
    socket.on("message", () => this.answered());
    socket.on("close", () => this.stop());
    // A socket that fails closes after it.
    socket.on("error", () => undefined);
    this.saysStillThere();
  }

  /** How it stops watching, called at once when the browser left already. */
  watchesUntil(leave: () => void): void {
    if (this.closed) leave();
    else this.leave = leave;
  }

  picture(png: Uint8Array): void {
    this.newest = png;
    this.sendNewest();
  }

  over(why: "emulator-ended" | "screen-lost"): void {
    if (why === "emulator-ended") {
      this.close(EMULATOR_SCREEN_ENDED_CLOSE_CODE, "The emulator isn't running.");
    } else this.close(TRY_AGAIN_CLOSE_CODE, "The emulator's screen stopped coming.");
  }

  private answered(): void {
    if (this.closed || !this.unanswered) return;
    this.unanswered = false;
    this.saysStillThere();
    this.sendNewest();
  }

  private sendNewest(): void {
    if (this.unanswered || this.newest === undefined) return;
    const png = this.newest;
    this.newest = undefined;
    this.send(png);
  }

  private send(message: Uint8Array): void {
    if (this.closed) return;
    this.unanswered = true;
    this.socket.send(message);
    this.waitFor(EMULATOR_SCREEN_LOST_MS, () =>
      this.close(TRY_AGAIN_CLOSE_CODE, "The browser stopped answering."),
    );
  }

  private saysStillThere(): void {
    this.waitFor(EMULATOR_SCREEN_STILL_MS, () => this.send(NOTHING_CHANGED));
  }

  private waitFor(ms: number, then: () => void): void {
    this.wait?.cancel();
    const at = new Date(this.schedule.now().getTime() + ms);
    this.wait = this.schedule.once("emulator-screen", at, () => {
      then();
      return Promise.resolve();
    });
  }

  private close(code: number, reason: string): void {
    this.stop();
    this.socket.close(code, reason);
  }

  /** Reads the screen no longer, without waiting for a browser that is gone to close. */
  private stop(): void {
    if (this.closed) return;
    this.closed = true;
    this.newest = undefined;
    this.wait?.cancel();
    this.leave();
  }
}

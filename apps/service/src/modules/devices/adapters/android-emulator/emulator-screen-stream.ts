import { connect as connectHttp2, constants } from "node:http2";
import { connect } from "node:net";
import type { ScreenFollower } from "../../ports/android-emulators.js";
import { MessageReader, pngOfImage, screenshotRequest } from "./screenshot-messages.js";

const STREAM_SCREENSHOT = "/android.emulation.control.EmulatorController/streamScreenshot";
/** The least time between two pictures: the emulator, held back meanwhile, makes none it must drop. */
const PICTURE_EVERY_MS = 100;
/** The box the Task page's pictures fit in: 540 × 1200. */
const WATCHED_BOX_PIXELS = 1200;
/** The box of a picture as large as the screen, 1080 × 2400. */
const SCREEN_BOX_PIXELS = 2400;
/** How much smaller each next box is while a picture is over its size. */
const SMALLER_BY = 0.75;
/** How long a picture may take, which a phone with its screen off never sends. */
const SCREENSHOT_TIMEOUT_MS = 10_000;

const NO_PICTURE = "The emulator sent no picture of its screen; it may be off.";

/**
 * Follows the emulator's screen through its control's socket, gRPC over HTTP/2, until the answer is
 * called. Node's own HTTP/2 rather than a gRPC client: this is the one call made, and a client would
 * read pictures ahead of the one shown.
 */
export function followScreenStream(
  socketPath: string,
  follower: ScreenFollower,
  boxPixels = WATCHED_BOX_PIXELS,
): () => void {
  const session = connectHttp2("http://localhost", {
    createConnection: () => connect({ path: socketPath }),
  });
  const reader = new MessageReader();
  let resuming: NodeJS.Timeout | undefined;
  let over = false;
  const end = () => {
    over = true;
    clearTimeout(resuming);
    session.destroy();
  };
  const lost = () => {
    if (over) return;
    end();
    follower.lost();
  };
  session.on("error", lost);
  session.on("close", lost);

  const call = session.request({
    [constants.HTTP2_HEADER_METHOD]: "POST",
    [constants.HTTP2_HEADER_PATH]: STREAM_SCREENSHOT,
    [constants.HTTP2_HEADER_CONTENT_TYPE]: "application/grpc",
    [constants.HTTP2_HEADER_TE]: "trailers",
  });
  call.on("error", lost);
  call.on("close", lost);
  call.on("data", (chunk: Buffer) => {
    let png: Buffer | undefined;
    try {
      const newest = reader.push(chunk).at(-1);
      png = newest === undefined ? undefined : pngOfImage(newest);
    } catch {
      lost();
      return;
    }
    if (png === undefined || over) return;
    call.pause();
    resuming = setTimeout(() => call.resume(), PICTURE_EVERY_MS);
    follower.picture(png);
  });
  call.end(screenshotRequest(boxPixels));
  return end;
}

/** The screen now, a PNG as large as it, or scaled down until it is at most `maxBytes`. */
export async function screenshotWithin(socketPath: string, maxBytes: number): Promise<Uint8Array> {
  for (let boxPixels = SCREEN_BOX_PIXELS; ; boxPixels = Math.floor(boxPixels * SMALLER_BY)) {
    const png = await firstPicture(socketPath, boxPixels);
    if (png.length <= maxBytes) return png;
  }
}

function firstPicture(socketPath: string, boxPixels: number): Promise<Uint8Array> {
  return new Promise((taken, failed) => {
    const none = () => {
      clearTimeout(timeout);
      stop();
      failed(new Error(NO_PICTURE));
    };
    const timeout = setTimeout(none, SCREENSHOT_TIMEOUT_MS);
    const stop = followScreenStream(
      socketPath,
      {
        picture: (png) => {
          clearTimeout(timeout);
          stop();
          taken(png);
        },
        lost: none,
      },
      boxPixels,
    );
  });
}

import { connect as connectHttp2, constants } from "node:http2";
import { connect } from "node:net";
import type { ScreenFollower } from "../../ports/android-emulators.js";
import { MessageReader, pngOfImage, SCREENSHOT_REQUEST } from "./screenshot-messages.js";

const STREAM_SCREENSHOT = "/android.emulation.control.EmulatorController/streamScreenshot";
/** The least time between two pictures: the emulator, held back meanwhile, makes none it must drop. */
const PICTURE_EVERY_MS = 100;

/**
 * Follows the emulator's screen through its control's socket, gRPC over HTTP/2, until the answer is
 * called. Node's own HTTP/2 rather than a gRPC client: this is the one call made, and a client would
 * read pictures ahead of the one shown.
 */
export function followScreenStream(socketPath: string, follower: ScreenFollower): () => void {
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
  call.end(SCREENSHOT_REQUEST);
  return end;
}

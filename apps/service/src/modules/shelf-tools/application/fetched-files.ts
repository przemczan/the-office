import { Injectable } from "@nestjs/common";
import { ShelfToolRefused } from "../domain/shelf-tool-refused.js";
import { ToolCallRefused, type ToolRequestAnswer } from "../domain/tool-call.js";
import { FETCHED_FILE_BYTES, pathProblem, type ToolFile } from "../domain/tool-files.js";
import { Internet } from "../ports/internet.js";

/**
 * Files The Office fetches for an Agent building a tool (spec §2.19, "Files"): from the internet
 * alone, never the home network, as the Agent can read what comes back.
 */
@Injectable()
export class FetchedFiles {
  constructor(private readonly internet: Internet) {}

  /** The file at `address`, to be the tool's `path`; refused in words the Agent can act on. */
  async fetch(path: string, address: string): Promise<ToolFile> {
    const problem = pathProblem(path);
    if (problem !== undefined) throw new ShelfToolRefused([problem]);
    const { status, body } = await this.answerOf(address);
    if (status < 200 || status > 299) {
      throw new ShelfToolRefused([`${address} answered with status ${status}, not a file.`]);
    }
    if (body.byteLength === 0) throw new ShelfToolRefused([`${address} answered an empty file.`]);
    return { path, content: body, fetchedFrom: address };
  }

  private async answerOf(address: string): Promise<ToolRequestAnswer> {
    try {
      return await this.internet.send(
        { address, method: "GET", headers: [], body: null },
        { homeNetwork: false, sites: null, receivedBytes: FETCHED_FILE_BYTES },
      );
    } catch (error) {
      if (!(error instanceof ToolCallRefused)) throw error;
      throw new ShelfToolRefused([
        error.code === "not-allowed"
          ? "A file comes from the internet alone, never from the home network."
          : error.message,
      ]);
    }
  }
}

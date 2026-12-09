import {
  BadRequestException,
  Catch,
  Controller,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  StreamableFile,
  UseFilters,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { dispositionOf } from "../../../../platform/http/content-disposition.js";
import { FilesSpaceDownloads } from "../../application/files-space-downloads.js";
import { parseRangeHeader, RangeNotSatisfiable } from "../../domain/byte-ranges.js";
import { FilesSpaceRefusalsFilter } from "./files-space-refusals.filter.js";

/** Images a browser shows without running anything; an SVG can carry scripts, so it isn't one. */
const SAFE_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/bmp",
]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A range past the file's end answers 416, naming the size so the client can ask again. */
@Catch(RangeNotSatisfiable)
class RangeNotSatisfiableFilter implements ExceptionFilter<RangeNotSatisfiable> {
  catch(error: RangeNotSatisfiable, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
      .setHeader("Content-Range", `bytes */${String(error.size)}`)
      .json({ statusCode: 416, message: error.message });
  }
}

/** Downloads (spec §2.17, "Downloads"): a file as it is, whole or by range, and a zip of entries. */
@Controller("files-spaces/:id")
@UseFilters(FilesSpaceRefusalsFilter, RangeNotSatisfiableFilter)
export class FilesSpaceDownloadsController {
  constructor(private readonly downloads: FilesSpaceDownloads) {}

  /**
   * Typed by the file's judged kind, not by a name an uploader chose, since it is opened on The
   * Office's own origin: a text file as plain text, a raster image as itself, any other file as a
   * download.
   */
  @Get("entries/:entryId/content")
  async content(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("entryId", ParseUUIDPipe) entryId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const asked = parseRangeHeader(request.headers.range);
    const { entry, size, range, stream } = await this.downloads.content(id, entryId, asked);
    const serving = servingOf(entry.name, entry.text === true, entry.mediaType);
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Accept-Ranges", "bytes");
    if (range === undefined) {
      response.setHeader("Content-Length", size);
    } else {
      response.status(HttpStatus.PARTIAL_CONTENT);
      response.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
      response.setHeader("Content-Length", range.end - range.start + 1);
    }
    return new StreamableFile(stream, serving);
  }

  @Get("zip")
  async zip(
    @Param("id", ParseUUIDPipe) id: string,
    @Query("entries") entries: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const ids = typeof entries === "string" ? entries.split(",").filter((each) => each !== "") : [];
    if (ids.length === 0 || ids.some((each) => !UUID.test(each))) {
      throw new BadRequestException("Name the entries to zip as entries=<id>,<id>.");
    }
    const { name, stream } = await this.downloads.zip(id, ids);
    response.setHeader("Cache-Control", "no-cache");
    response.setHeader("X-Content-Type-Options", "nosniff");
    return new StreamableFile(stream, {
      type: "application/zip",
      disposition: dispositionOf("attachment", name),
    });
  }
}

function servingOf(
  name: string,
  text: boolean,
  mediaType: string | null,
): { type: string; disposition: string } {
  if (text) {
    return { type: "text/plain; charset=utf-8", disposition: dispositionOf("inline", name) };
  }
  if (mediaType !== null && SAFE_IMAGE_TYPES.has(mediaType)) {
    return { type: mediaType, disposition: dispositionOf("inline", name) };
  }
  return { type: "application/octet-stream", disposition: dispositionOf("attachment", name) };
}

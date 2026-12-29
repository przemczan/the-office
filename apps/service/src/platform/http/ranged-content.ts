import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from "@nestjs/common";
import type { Response } from "express";
import { RangeNotSatisfiable, type ByteRange } from "../files/byte-ranges.js";

/** A range past the file's end answers 416, naming the size so the client can ask again. */
@Catch(RangeNotSatisfiable)
export class RangeNotSatisfiableFilter implements ExceptionFilter<RangeNotSatisfiable> {
  catch(error: RangeNotSatisfiable, host: ArgumentsHost): void {
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
      .setHeader("Content-Range", `bytes */${String(error.size)}`)
      .json({ statusCode: 416, message: error.message });
  }
}

/** Marks `response` as `range` of a file of `size` bytes (206). */
export function answerRange(response: Response, range: ByteRange, size: number): void {
  response.status(HttpStatus.PARTIAL_CONTENT);
  response.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${size}`);
  response.setHeader("Content-Length", range.end - range.start + 1);
}

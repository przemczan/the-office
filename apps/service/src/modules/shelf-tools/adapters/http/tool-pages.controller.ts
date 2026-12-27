import { Controller, Get, HttpStatus, Req, Res } from "@nestjs/common";
import { TOOL_PAGES_PATH } from "@the-office/contracts";
import type { Request, Response } from "express";
import { OfficeAddresses } from "../../../../platform/http/office-addresses.js";
import { OWN_ORIGIN_CONNECTIONS_ONLY } from "../../../../platform/http/sandboxed-html.js";
import { OpenWithoutSignIn } from "../../../../platform/http/sign-in-guard.js";
import { ToolPages } from "../../application/tool-pages.js";
import { toolPageHeaders } from "../../domain/tool-page-policy.js";

/** A pass as it is given, then the path of one file, as the browser sent them. */
const PAGE_ADDRESS = new RegExp(`^${TOOL_PAGES_PATH}/([A-Za-z0-9_-]+)/([^?#]*)`);

/**
 * The tools' pages (spec §2.19, "How it is served"), open without sign-in: the pass in the address
 * stands in for it, and no cookie is read here. It answers everything below its path, so nothing
 * there falls through to the web app's own page, a 404 as cut off as a page.
 */
@Controller()
@OpenWithoutSignIn()
export class ToolPagesController {
  constructor(
    private readonly pages: ToolPages,
    private readonly addresses: OfficeAddresses,
  ) {}

  @Get(`${TOOL_PAGES_PATH}/{*path}`)
  async serve(@Req() request: Request, @Res() response: Response): Promise<void> {
    const [, pass = "", path = ""] = PAGE_ADDRESS.exec(request.originalUrl) ?? [];
    const passAddress = this.passAddress(request, pass);
    response.set(OWN_ORIGIN_CONNECTIONS_ONLY);
    // As for a held tool until it is known, so an answer without a file is cut off too.
    response.set(toolPageHeaders(passAddress, true));
    const file = await this.pages.file(pass, path);
    if (!file) {
      response.status(HttpStatus.NOT_FOUND).type("text/plain").end("There is no such page.");
      return;
    }
    response.set(toolPageHeaders(passAddress, file.held));
    response.setHeader("Content-Type", file.contentType);
    response.end(file.content);
  }

  /** The pass's address as the browser wrote it: the `Host` was checked before any route. */
  private passAddress(request: Request, pass: string): string {
    const scheme = this.addresses.addressOf(request).secure ? "https" : "http";
    const host = request.headers.host?.toLowerCase() ?? "";
    return `${scheme}://${host}${TOOL_PAGES_PATH}/${pass}/`;
  }
}

import { Injectable } from "@nestjs/common";
import { pdfPagesOf } from "../../../../platform/file-reading/pdf-text.js";
import { PdfPages } from "../../ports/pdf-pages.js";

/** PDF.js through unpdf: plain JavaScript, so nothing to install on the workstation. */
@Injectable()
export class UnpdfPdfPages extends PdfPages {
  textOf(content: Uint8Array): Promise<readonly string[]> {
    return pdfPagesOf(content);
  }
}

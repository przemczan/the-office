import { Injectable } from "@nestjs/common";
import { drawnPartsAsText } from "@the-office/contracts";
import { DrawnPartsText } from "../../ports/drawn-parts-text.js";

/** The contracts' reading of drawn parts, which the web draws and copies them by too. */
@Injectable()
export class ContractDrawnPartsText extends DrawnPartsText {
  of(markdown: string): string {
    return drawnPartsAsText(markdown);
  }
}

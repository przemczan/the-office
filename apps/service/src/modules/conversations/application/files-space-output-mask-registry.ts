import { Injectable } from "@nestjs/common";
import type { FilesSpaceOutputMasks } from "../ports/files-space-output-masks.js";
import { NO_MASK, type TextMask } from "../ports/project-output-masks.js";

/**
 * The Files spaces' credentials mask, given by Files as The Office starts through the composition
 * root (the module template's registry). With none registered, it hides nothing.
 */
@Injectable()
export class FilesSpaceOutputMaskRegistry implements TextMask {
  private registered: FilesSpaceOutputMasks = NO_MASK;

  register(masks: FilesSpaceOutputMasks): void {
    this.registered = masks;
  }

  mask(text: string): string {
    return this.registered.mask(text);
  }
}

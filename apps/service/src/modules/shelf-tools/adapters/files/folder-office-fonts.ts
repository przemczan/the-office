import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { OfficeFonts } from "../../ports/office-fonts.js";

/** The fonts from the design system's folder, each read once. */
export class FolderOfficeFonts extends OfficeFonts {
  private readonly fonts = new Map<string, Promise<Uint8Array>>();

  constructor(private readonly folder: string) {
    super();
  }

  read(font: string): Promise<Uint8Array> {
    const known = this.fonts.get(font);
    if (known) return known;
    const reading = readFile(join(this.folder, font));
    this.fonts.set(font, reading);
    // A failed read is tried again at the next request.
    reading.catch(() => this.fonts.delete(font));
    return reading;
  }
}

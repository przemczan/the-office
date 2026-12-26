/** The Office's own font files, which `office.css` hands to every tool. */
export abstract class OfficeFonts {
  abstract read(font: string): Promise<Uint8Array>;
}

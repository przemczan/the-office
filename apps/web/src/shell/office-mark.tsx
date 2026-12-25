import { OFFICE_ICON_FILES, OFFICE_LOGO_FILES, type PaletteBase } from "@the-office/ui";
import type { ReactNode } from "react";

/** The icon files' artboard. The building's box is 48 units tall over its whole height. */
const ICON = { width: 640, height: 698 } as const;

/** The logo files' artboard, and the building's same box in it, inside the file's own margin. */
const LOGO = {
  width: 640,
  height: 145,
  buildingBox: { x: 6.58, y: 6.73, height: 131.54 },
} as const;

interface OfficeBrandProps {
  /** The building's height in pixels, the same in the icon and in the logo. */
  readonly size: number;
  /** The base of the palette shown, which chooses the light or the dark file. */
  readonly tone: PaletteBase;
}

/** The Office's icon, the building alone. Decorative: what holds it names it. */
export function OfficeMark({ size, tone }: OfficeBrandProps): ReactNode {
  return (
    <img
      src={OFFICE_ICON_FILES[tone]}
      alt=""
      width={(size * ICON.width) / ICON.height}
      height={size}
      style={{ display: "block", flex: "none" }}
    />
  );
}

/**
 * The Office's full logo, the building and the name. The file's own margin hangs outside the
 * layout, so the building stands exactly where an `OfficeMark` of the same size would.
 */
export function OfficeLogo({
  size,
  tone,
  name = "",
}: OfficeBrandProps & {
  /** What a screen reader calls it; decorative without one, where what holds it is named. */
  readonly name?: string;
}): ReactNode {
  const scale = size / LOGO.buildingBox.height;
  return (
    <img
      src={OFFICE_LOGO_FILES[tone]}
      alt={name}
      width={LOGO.width * scale}
      height={LOGO.height * scale}
      style={{
        display: "block",
        flex: "none",
        margin: `${-LOGO.buildingBox.y * scale}px ${-LOGO.buildingBox.x * scale}px`,
      }}
    />
  );
}

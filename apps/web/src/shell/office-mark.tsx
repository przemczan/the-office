import { OFFICE_ICON_FILES, OFFICE_LOGO_FILES, type PaletteBase } from "@the-office/ui";
import type { ReactNode } from "react";

/** The logo files' artboard, and the icon's square tile in it, inside the file's own margin. */
const LOGO = {
  width: 640,
  height: 138,
  iconTile: { x: 6.26, y: 6.37, size: 125.26 },
} as const;

interface OfficeBrandProps {
  /** The side of the icon's square tile in pixels, the same in the icon and in the logo. */
  readonly size: number;
  /** The base of the palette shown, which chooses the light or the dark file. */
  readonly tone: PaletteBase;
}

/** The Office's icon, the open door alone. Decorative: what holds it names it. */
export function OfficeMark({ size, tone }: OfficeBrandProps): ReactNode {
  return (
    <img
      src={OFFICE_ICON_FILES[tone]}
      alt=""
      width={size}
      height={size}
      style={{ display: "block", flex: "none" }}
    />
  );
}

/**
 * The Office's full logo, the open door and the name. The file's own margin hangs outside the
 * layout, so the open door stands exactly where an `OfficeMark` of the same size would.
 */
export function OfficeLogo({
  size,
  tone,
  name = "",
}: OfficeBrandProps & {
  /** What a screen reader calls it; decorative without one, where what holds it is named. */
  readonly name?: string;
}): ReactNode {
  const scale = size / LOGO.iconTile.size;
  return (
    <img
      src={OFFICE_LOGO_FILES[tone]}
      alt={name}
      width={LOGO.width * scale}
      height={LOGO.height * scale}
      style={{
        display: "block",
        flex: "none",
        margin: `${-LOGO.iconTile.y * scale}px ${-LOGO.iconTile.x * scale}px`,
      }}
    />
  );
}

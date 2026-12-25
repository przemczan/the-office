import iconDark from "../../../design-system/assets/logo/the-office-icon-dark.svg";
import iconLight from "../../../design-system/assets/logo/the-office-icon-light.svg";
import logoDark from "../../../design-system/assets/logo/the-office-logo-dark.svg";
import logoLight from "../../../design-system/assets/logo/the-office-logo-light.svg";
import type { PaletteBase } from "./appearance/apply-appearance.ts";

type FileByBase = Readonly<Record<PaletteBase, string>>;

/** The addresses of The Office's icon, the open door alone, for a light and a dark palette. */
export const OFFICE_ICON_FILES: FileByBase = { light: iconLight, dark: iconDark };

/** The addresses of The Office's full logo, the open door and the name, likewise. */
export const OFFICE_LOGO_FILES: FileByBase = { light: logoLight, dark: logoDark };

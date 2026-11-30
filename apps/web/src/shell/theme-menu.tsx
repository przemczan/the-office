import {
  DENSITIES,
  Icon,
  Menu,
  PALETTES,
  PaletteSwatch,
  useAppearance,
  type Density,
  type Palette,
} from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { RailItemFace, RailItemTooltip } from "./rail-item.tsx";

const PALETTE_IDS = Object.keys(PALETTES) as Palette[];
const DENSITY_IDS = Object.keys(DENSITIES) as Density[];

/** Fewer rows, more air: each density's icon, in the place of a palette's swatch. */
const DENSITY_ICONS: Record<Density, string> = {
  compact: "rows-4",
  comfortable: "rows-3",
  relaxed: "rows-2",
};

export interface ThemeChoice<Id extends string> {
  readonly id: Id;
  readonly name: string;
  readonly chosen: boolean;
  readonly choose: () => void;
}

export interface ThemeChoices {
  readonly palettes: readonly ThemeChoice<Palette>[];
  readonly densities: readonly ThemeChoice<Density>[];
}

/** The palettes and densities with the one in use marked, as the rail's Theme menu and More offer them. */
export function useThemeChoices(): ThemeChoices {
  const { palette, choosePalette, density, chooseDensity } = useAppearance();
  return {
    palettes: PALETTE_IDS.map((id) => ({
      id,
      name: PALETTES[id].name,
      chosen: id === palette,
      choose: () => choosePalette(id),
    })),
    densities: DENSITY_IDS.map((id) => ({
      id,
      name: DENSITIES[id].name,
      chosen: id === density,
      choose: () => chooseDensity(id),
    })),
  };
}

/** A choice's name, with a check when it is the one in use. */
function ThemeChoiceName({ name, chosen }: { readonly name: string; readonly chosen: boolean }) {
  return (
    <span className="menu-choice">
      {name}
      {chosen && <Icon name="check" size={14} />}
    </span>
  );
}

/**
 * The palette and the density, chosen from the rail as in Account › Appearance and saved to the
 * account (`AccountAppearance`); until a palette is chosen the system's light or dark is shown.
 */
export function ThemeMenu(): ReactNode {
  const { palettes, densities } = useThemeChoices();
  const [open, setOpen] = useState(false);
  return (
    <span className="shell-theme-menu">
      <Menu
        open={open}
        onOpenChange={setOpen}
        align="start"
        width={180}
        trigger={
          // The label would cover the open menu.
          <RailItemTooltip label="Theme" open={open ? false : undefined}>
            <button type="button" className="shell-rail-item" aria-label="Theme">
              <RailItemFace icon="palette" label="Theme" />
            </button>
          </RailItemTooltip>
        }
        items={[
          { heading: "Palette" },
          ...palettes.map(({ id, name, chosen, choose }) => ({
            icon: <PaletteSwatch palette={id} />,
            label: <ThemeChoiceName name={name} chosen={chosen} />,
            onSelect: choose,
          })),
          { divider: true },
          { heading: "Density" },
          ...densities.map(({ id, name, chosen, choose }) => ({
            icon: <Icon name={DENSITY_ICONS[id]} size={14} />,
            label: <ThemeChoiceName name={name} chosen={chosen} />,
            onSelect: choose,
          })),
        ]}
      />
    </span>
  );
}

import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Icon, PaletteSwatch, SegmentedControl, Sheet } from "@the-office/ui";
import type { ReactNode } from "react";
import { userQueries } from "../api/users.ts";
import { useShowingPage } from "./showing-page.ts";
import { SETTINGS, SURFACES } from "./surfaces.ts";
import { useThemeChoices } from "./theme-menu.tsx";
import { useUserMenuItems } from "./user-menu.tsx";

const ROW_ICON_SIZE = 18;

/**
 * What the rail holds that the tab bar doesn't, on a phone: the other surfaces, Settings, the
 * theme, and the account. Each item does what its rail or menu item does; a surface or an account
 * item then closes the sheet, while a theme choice leaves it open so the change shows.
 * A Sheet never holds a `role="menu"`: an open menu holds Escape back from every window.
 */
export function MoreSheet({
  open,
  onClose,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
}): ReactNode {
  const account = useQuery(userQueries.account()).data;
  const { name, items } = useUserMenuItems();
  const { palettes, densities } = useThemeChoices();
  const showPage = useShowingPage();
  const surfaces = [...SURFACES.filter(({ phone }) => phone === "more"), SETTINGS];
  return (
    <Sheet open={open} title={name} description={account?.email} onClose={onClose}>
      <nav aria-label="More">
        {surfaces.map((surface) => (
          <Link
            key={surface.to}
            to={surface.to}
            className="shell-more-row"
            onClick={(event) => {
              onClose();
              showPage(surface.to)(event);
            }}
          >
            <Icon name={surface.icon} size={ROW_ICON_SIZE} />
            {surface.label}
          </Link>
        ))}
      </nav>
      <section className="shell-more-section" aria-label="Theme">
        <h3 className="overline">Palette</h3>
        <div className="shell-more-palettes">
          {palettes.map(({ id, name: paletteName, chosen, choose }) => (
            <button
              key={id}
              type="button"
              className="shell-more-palette"
              aria-pressed={chosen}
              onClick={choose}
            >
              <PaletteSwatch palette={id} />
              {paletteName}
            </button>
          ))}
        </div>
        <h3 className="overline">Density</h3>
        <SegmentedControl
          options={densities.map(({ id, name: densityName }) => ({
            value: id,
            label: densityName,
          }))}
          value={densities.find(({ chosen }) => chosen)?.id}
          onChange={(id) => densities.find((density) => density.id === id)?.choose()}
        />
      </section>
      <div className="shell-more-section">
        {items.map(({ icon, label, disabled, onSelect }) => (
          <button
            key={label}
            type="button"
            className="shell-more-row"
            disabled={disabled}
            onClick={() => {
              onClose();
              showPage(".")();
              onSelect();
            }}
          >
            {icon}
            {label}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

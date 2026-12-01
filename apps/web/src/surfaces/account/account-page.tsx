import { Outlet, useLocation } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SectionLayout, type MenuSection } from "../../shell/section-layout.tsx";
import "./account.css";

/** The account's sections, each a page of its own; later Tasks add theirs here. */
const SECTIONS: readonly MenuSection[] = [
  { to: "/account/profile", icon: "user-round", label: "Profile" },
  { to: "/account/authenticator", icon: "smartphone", label: "Authenticator" },
  { to: "/account/appearance", icon: "palette", label: "Appearance" },
  { to: "/account/notifications", icon: "bell", label: "Notifications" },
  { to: "/account/passkeys", icon: "key-round", label: "Passkeys" },
  { to: "/account/linked-identities", icon: "link", label: "Linked identities" },
  { to: "/account/signed-in-devices", icon: "monitor-smartphone", label: "Signed-in devices" },
];

/**
 * The signed-in user's account (spec §2.10): their own profile, password, authenticator,
 * appearance, Notifications settings, passkeys, linked identities and signed-in devices, each a
 * section beside the open one.
 */
export function AccountPage(): ReactNode {
  // Under its own address the menu is the whole page, where the sections are folded to one at a time.
  const showingSection = useLocation({
    select: ({ pathname }) => pathname.replace(/\/$/, "") !== "/account",
  });
  return (
    <div className="account-page">
      <SectionLayout
        label="Account"
        sections={SECTIONS}
        showingOpen={showingSection}
        back={{ label: "Account", to: "/account" }}
      >
        <Outlet />
      </SectionLayout>
    </div>
  );
}

import { useAppearance } from "@the-office/ui";
import type { ReactNode } from "react";
import { OfficeLogo } from "../../shell/office-mark.tsx";

/** The Office's full logo above the sign-in pages. */
export function OfficeName(): ReactNode {
  const { base } = useAppearance();
  return <OfficeLogo size={28} tone={base} name="The Office" />;
}

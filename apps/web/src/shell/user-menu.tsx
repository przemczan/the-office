import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { userQueries } from "../api/users.ts";
import { FloatingMenu } from "./floating-menu.tsx";
import { useSignOut } from "./use-sign-out.ts";

export interface UserMenuItem {
  readonly icon: ReactNode;
  readonly label: string;
  readonly disabled?: boolean;
  readonly onSelect: () => void;
}

/** The signed-in user's name, and what the user menu and the More sheet offer: Account and Sign out. */
export function useUserMenuItems(): {
  readonly name: string;
  readonly items: UserMenuItem[];
} {
  const account = useQuery(userQueries.account());
  const navigate = useNavigate();
  const signingOut = useSignOut();
  return {
    name: account.data?.name ?? "Account",
    items: [
      {
        icon: <Icon name="user-round" size={14} />,
        label: "Account",
        onSelect: () => void navigate({ to: "/account" }),
      },
      {
        icon: <Icon name="log-out" size={14} />,
        label: "Sign out",
        disabled: signingOut.isPending,
        onSelect: () => signingOut.mutate({ thisDevice: true }),
      },
    ],
  };
}

/** The top bar's user menu: the signed-in user's name, opening Account and Sign out. */
export function UserMenu(): ReactNode {
  const { name, items } = useUserMenuItems();
  return (
    <FloatingMenu
      align="end"
      width={200}
      trigger={
        <Button
          variant="ghost"
          iconLeft={<Icon name="circle-user-round" size={14} />}
          aria-label={`User menu: ${name}`}
        >
          <span className="shell-top-words user-menu-name">{name}</span>
        </Button>
      }
      items={items}
    />
  );
}

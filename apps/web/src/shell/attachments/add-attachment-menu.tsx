import { Button, Icon, Menu } from "@the-office/ui";
import type { ReactNode } from "react";
import { FloatingMenu } from "../floating-menu.tsx";

export const UPLOAD_FILES = "Upload files";
export const FROM_A_FILES_SPACE = "From a Files space";

/**
 * Add on work's Attachments (spec screens/task-page.md, "Files space links"): a menu of Upload
 * files and From a Files space, a Sheet on a phone.
 */
export function AddAttachmentMenu({
  inWindow = false,
  align = "end",
  onUpload,
  onFromFilesSpace,
}: {
  /**
   * In a window's body the list is drawn in place, above the window; on a page it is drawn on the
   * body (`FloatingMenu`), which lies under a window.
   */
  readonly inWindow?: boolean;
  /** The side of the button the menu lines up with. */
  readonly align?: "start" | "end";
  readonly onUpload: () => void;
  readonly onFromFilesSpace: () => void;
}): ReactNode {
  const ShownMenu = inWindow ? Menu : FloatingMenu;
  return (
    <ShownMenu
      title="Add"
      align={align}
      width={200}
      trigger={
        <Button size="sm" variant="secondary" iconLeft={<Icon name="paperclip" size={14} />}>
          Add
        </Button>
      }
      items={[
        { icon: <Icon name="upload" size={14} />, label: UPLOAD_FILES, onSelect: onUpload },
        {
          icon: <Icon name="folder" size={14} />,
          label: FROM_A_FILES_SPACE,
          onSelect: onFromFilesSpace,
        },
      ]}
    />
  );
}

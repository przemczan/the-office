// The design system for React: each component of design-system/components, typed by its .d.ts,
// and the appearance over its aliases. design-system/ stays as it is, so nothing outside this
// package imports it.
import { icons } from "lucide";
import type { JSX as ReactJSX } from "react";

declare global {
  // The .d.ts files return the global JSX.Element, which React 19's types no longer declare;
  // without it every component would return `any`.
  namespace JSX {
    type Element = ReactJSX.Element;
  }

  interface Window {
    lucide?: { readonly icons: typeof icons };
  }
}

// Icon draws from a global Lucide (design-system/readme.md, Iconography), meant to come from a CDN.
// The Office serves itself on localhost, so the same pinned version is bundled and set here, before
// any Icon renders. Icons are looked up by name, so the whole set is kept.
if (typeof window !== "undefined") window.lucide = { icons };

export {
  DENSITIES,
  PALETTES,
  type Density,
  type Palette,
  type PaletteBase,
} from "./appearance/apply-appearance.ts";
export type {
  Appearance,
  AppearanceChosenListener,
  ChosenAppearance,
} from "./appearance/appearance-store.ts";
export { DensityPreview } from "./appearance/density-preview.tsx";
export { PalettePreview } from "./appearance/palette-preview.tsx";
export { PaletteSwatch } from "./appearance/palette-swatch.tsx";
export { adoptAppearance, onAppearanceChosen, useAppearance } from "./appearance/use-appearance.ts";
export { OFFICE_ICON_FILES, OFFICE_LOGO_FILES } from "./office-logo-files.ts";

export {
  BarChart,
  type BarChartProps,
  type BarSeries,
} from "../../../design-system/components/charts/BarChart.jsx";
export {
  DonutChart,
  type DonutChartProps,
  type DonutDatum,
} from "../../../design-system/components/charts/DonutChart.jsx";
export {
  LineChart,
  type ChartSeries,
  type LineChartProps,
} from "../../../design-system/components/charts/LineChart.jsx";
export {
  Sparkline,
  type SparklineProps,
} from "../../../design-system/components/charts/Sparkline.jsx";
export { Avatar, type AvatarProps } from "../../../design-system/components/core/Avatar.jsx";
export { Badge, type BadgeProps } from "../../../design-system/components/core/Badge.jsx";
export { type ButtonProps } from "../../../design-system/components/core/Button.jsx";
export { type CardProps } from "../../../design-system/components/core/Card.jsx";
export { Icon, type IconProps } from "../../../design-system/components/core/Icon.jsx";
export { type IconButtonProps } from "../../../design-system/components/core/IconButton.jsx";
export { Tag, type TagProps } from "../../../design-system/components/core/Tag.jsx";
export {
  type DataTableColumn,
  type DataTableProps,
} from "../../../design-system/components/data/DataTable.jsx";
export {
  DescriptionList,
  type DescriptionItem,
  type DescriptionListProps,
} from "../../../design-system/components/data/DescriptionList.jsx";
export {
  ProgressBar,
  type ProgressBarProps,
} from "../../../design-system/components/data/ProgressBar.jsx";
export { StatCard, type StatCardProps } from "../../../design-system/components/data/StatCard.jsx";
export {
  Timeline,
  type TimelineItem,
  type TimelineProps,
} from "../../../design-system/components/data/Timeline.jsx";
export { Alert, type AlertProps } from "../../../design-system/components/feedback/Alert.jsx";
export {
  EmptyState,
  type EmptyStateProps,
} from "../../../design-system/components/feedback/EmptyState.jsx";
export {
  Skeleton,
  type SkeletonProps,
} from "../../../design-system/components/feedback/Skeleton.jsx";
export { Toast, type ToastProps } from "../../../design-system/components/feedback/Toast.jsx";
export { Checkbox, type CheckboxProps } from "../../../design-system/components/forms/Checkbox.jsx";
export {
  Field,
  type FieldProps,
  type InputProps,
} from "../../../design-system/components/forms/Input.jsx";
export {
  Radio,
  RadioGroup,
  type RadioGroupOption,
  type RadioGroupProps,
  type RadioProps,
} from "../../../design-system/components/forms/Radio.jsx";
export {
  type SegmentedControlProps,
  type SegmentedOption,
} from "../../../design-system/components/forms/SegmentedControl.jsx";
export {
  type SelectOption,
  type SelectProps,
} from "../../../design-system/components/forms/Select.jsx";
export { Switch, type SwitchProps } from "../../../design-system/components/forms/Switch.jsx";
export { Textarea, type TextareaProps } from "../../../design-system/components/forms/Textarea.jsx";
export {
  Breadcrumbs,
  type BreadcrumbItem,
  type BreadcrumbsProps,
} from "../../../design-system/components/navigation/Breadcrumbs.jsx";
export {
  PageHeader,
  type PageHeaderProps,
} from "../../../design-system/components/navigation/PageHeader.jsx";
export {
  Pagination,
  type PaginationProps,
} from "../../../design-system/components/navigation/Pagination.jsx";
export {
  Sidebar,
  type SidebarItem,
  type SidebarProps,
  type SidebarSection,
} from "../../../design-system/components/navigation/Sidebar.jsx";
export {
  Tabs,
  type TabItem,
  type TabsProps,
} from "../../../design-system/components/navigation/Tabs.jsx";
export { Topbar, type TopbarProps } from "../../../design-system/components/navigation/Topbar.jsx";
export { type DrawerProps } from "../../../design-system/components/overlays/Drawer.jsx";
export {
  createSidePanelWidthStore,
  SidePanelEdge,
  type SidePanelEdgeProps,
  type SidePanelWidths,
  type SidePanelWidthStore,
} from "./side-panel-edge.tsx";
export {
  Dialog,
  Drawer,
  isTopmost,
  Tooltip,
  useCloseOnEscape,
  useEscapeWaitsFor,
  type DialogMoreAction,
  type DialogProps,
  type DialogSize,
  type DialogStep,
  type DialogWholeStep,
  type TooltipProps,
} from "./overlays.tsx";
export { Sheet, SheetAction, type SheetProps } from "./sheet.tsx";
export { useLeavingRef } from "./leave-animation.ts";
export { isPhoneNow, useNoHover, usePhone } from "./phone.ts";
export {
  BackClosesProvider,
  browserHistoryLayers,
  layerDepthOf,
  useBackCloses,
  type BackLayers,
} from "./back-closes.tsx";
export { PlainMark, Popover, type PlainMarkProps, type PopoverProps } from "./popover.tsx";
export { Card } from "./card.tsx";
export {
  Button,
  DataTable,
  IconButton,
  Input,
  SegmentedControl,
  Select,
} from "./sized-controls.tsx";
export {
  GroupedSelect,
  type GroupedSelectGroup,
  type GroupedSelectOption,
  type GroupedSelectProps,
} from "./grouped-select.tsx";
export {
  SearchableSelect,
  type SearchableSelectOption,
  type SearchableSelectProps,
} from "./searchable-select.tsx";
export { FoldButton } from "./fold-button.tsx";
export { LinkButton } from "./link-button.tsx";
export { SplitButton, type SplitButtonProps } from "./split-button.tsx";
export { Stepper, type StepperProps } from "./stepper.tsx";
export {
  PickList,
  PickListGroup,
  PickListItem,
  type PickListGroupProps,
  type PickListItemProps,
  type PickListProps,
  type PickListRowParts,
} from "./pick-list.tsx";
export { TextButton } from "./text-button.tsx";
export { RadioList, type RadioListOption, type RadioListProps } from "./radio-list.tsx";
export { CheckboxList, type CheckboxListOption, type CheckboxListProps } from "./checkbox-list.tsx";
export { Menu, type MenuItem, type MenuProps } from "./menu.tsx";
export {
  ChartBlock,
  ChartRead,
  type ChartBlockProps,
  type ChartFailure,
  type ChartReadProps,
} from "./charts/chart-block.tsx";
export { ChartKey, type ChartKeyItem } from "./charts/chart-key.tsx";
export {
  chartLookClass,
  ChartStrip,
  ChartSwatch,
  type ChartLook,
  type ChartStripPart,
} from "./charts/chart-look.tsx";
export {
  ChartPanel,
  ChartWithPanel,
  type ChartPanelProps,
  type ChartPanelSteps,
} from "./charts/chart-panel.tsx";
export { chartStepsProps } from "./charts/chart-steps.ts";
export {
  ChartDotSwatch,
  DotsChart,
  type ChartDotShape,
  type DotsChartDot,
  type DotsChartProps,
} from "./charts/dots-chart.tsx";
export {
  FiguresChart,
  type FiguresChartProps,
  type FiguresChartSeries,
} from "./charts/figures-chart.tsx";
export {
  LanesChart,
  type ChartLane,
  type LanesChartBar,
  type LanesChartProps,
} from "./charts/lanes-chart.tsx";
export { SharesChart, type SharesChartProps } from "./charts/shares-chart.tsx";

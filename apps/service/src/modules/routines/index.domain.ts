/**
 * The domain entry of the module: the rules of its domain other modules' domain layers use. It
 * re-exports only its own `domain/`, so importing it loads no Nest module, no port and no adapter
 * (apps/service/docs/module-template.md).
 */
export {
  atTimeOfDay,
  isTimeOfDay,
  weekdayOf,
  type TimeOfDay,
  type Weekday,
} from "./domain/office-clock.js";

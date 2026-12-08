/**
 * The domain entry of the module: the pure values of its domain other modules' domain layers use.
 * It re-exports only its own `domain/`, so importing it loads no Nest module, no port and no adapter
 * (apps/service/docs/module-template.md). Everything here is in `index.ts` too.
 */
export { FORMER_USER } from "./domain/git-state-operation.js";

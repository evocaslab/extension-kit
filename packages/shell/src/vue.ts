// The parts of `shell` that need Vue. They have their own entry, so that `./shell` bundles where Vue is not installed.
export { syncStored, useStored } from "./useStored";
export type { Stored, StoredOptions } from "./useStored";
export { useEscape } from "./useEscape";
export type { KeyTarget } from "./useEscape";

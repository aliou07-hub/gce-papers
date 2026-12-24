import { clsx } from "clsx";

/**
 * Joins class names. The defaults of our components (btn-base, panel-base,
 * field) live in the "components" layer of globals.css, so a utility class
 * passed to a component always wins: no merging library to download.
 */
export const cn = clsx;

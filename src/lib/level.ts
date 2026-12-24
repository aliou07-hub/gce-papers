import type { GceLevel } from "./types";

export const LEVELS: readonly GceLevel[] = ["O_LEVEL", "A_LEVEL"];
export const LEVEL_LABEL: Record<GceLevel, string> = { O_LEVEL: "O Level", A_LEVEL: "A Level" };
/** Remembers which level the student is revising. A display choice only: it never grants access. */
export const LEVEL_COOKIE = "gce_level";

export const isLevel = (v: unknown): v is GceLevel => v === "O_LEVEL" || v === "A_LEVEL";

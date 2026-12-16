// Shapes shared by the server action and the client form. The submitted secrets are never part of any state.
import type { R2FieldErrors } from "@/server/core/r2";
import type { MetaFieldErrors } from "@/server/db/meta-app";

export interface R2SaveState { status: "idle" | "saved" | "error"; message?: string; fieldErrors?: R2FieldErrors }
export const IDLE_R2: R2SaveState = { status: "idle" };

export interface MetaSaveState { status: "idle" | "saved" | "error"; message?: string; fieldErrors?: MetaFieldErrors }
export const IDLE_META: MetaSaveState = { status: "idle" };

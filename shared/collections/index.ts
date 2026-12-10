import type { CollectionSpec, RecordBase } from "./base";
import { crawls } from "./crawls";
import { jobs } from "./jobs";
import { schedules } from "./schedules";

export const COLLECTIONS = { crawls, jobs, schedules } as const;
export type CollectionName = keyof typeof COLLECTIONS;
export type FieldsOf<N extends CollectionName> = (typeof COLLECTIONS)[N] extends CollectionSpec<infer F> ? F : never;
export type RecordOf<N extends CollectionName> = RecordBase & FieldsOf<N>;
export type AnyRecord = RecordOf<CollectionName>;

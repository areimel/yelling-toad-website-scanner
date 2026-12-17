// Schema 004: jobs and schedules carry their own outputs (shared/crawl/outputs.ts), stored as JSON text. A job's is null
// for a manual job (the settings are read when it starts); a schedule's is never null, and existing rows get "make nothing".
import type { Migration } from "./index";

const NONE = '{"reportMd":false,"reportPdf":false,"sitemap":null}';

const sql = `
ALTER TABLE jobs ADD COLUMN outputs TEXT;
ALTER TABLE schedules ADD COLUMN outputs TEXT NOT NULL DEFAULT '${NONE}';
`;

export const OUTPUTS: Migration = { version: 4, name: "outputs", sql };

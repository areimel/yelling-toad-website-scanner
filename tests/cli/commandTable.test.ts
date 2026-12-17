import { describe, expect, expectTypeOf, it } from "vitest";
import { CRAWL_SETTING_KEYS } from "../../shared/crawl/crawlSettings";
import { COMMAND_NAMES, COMMAND_TABLE, CONFIG_FLAGS, GLOBAL_FLAGS, commandDef, type CommandFlags, type CommandPositionals, type FlagDef } from "../../cli/commandTable";
import { COMMANDS } from "../../cli/commands";
import { FLAG_OF_SETTING } from "../../cli/crawlSettingsFlags";

describe("command table", () => {
  it("every command has a registry entry and nothing else does", () => {
    expect(Object.keys(COMMANDS).sort()).toEqual([...COMMAND_NAMES].sort());
  });

  it("has exactly the design's commands", () => {
    expect(COMMAND_NAMES).toEqual(["crawl", "resume", "outputs", "list", "show", "delete", "issues", "rows", "export", "url", "config", "schema", "help"]);
  });

  it("flag names and short names are unique per command, global flags included", () => {
    for (const name of COMMAND_NAMES) {
      const flags: readonly FlagDef[] = [...GLOBAL_FLAGS, ...commandDef(name).flags];
      const names = flags.map((f) => f.name);
      expect(new Set(names).size, name).toBe(names.length);
      const shorts = flags.flatMap((f) => (f.short ? [f.short] : []));
      expect(new Set(shorts).size, name).toBe(shorts.length);
    }
  });

  it("every config flag maps to a real CrawlSettings key, and every key has exactly one flag", () => {
    const keys = CONFIG_FLAGS.map((f) => f.setting);
    for (const k of keys) expect(CRAWL_SETTING_KEYS).toContain(k);
    expect([...keys].sort()).toEqual([...CRAWL_SETTING_KEYS].sort());
    for (const k of CRAWL_SETTING_KEYS) expect(FLAG_OF_SETTING[k]).toBeDefined();
  });

  it("boolean config flags say which value they set; others do not", () => {
    for (const f of CONFIG_FLAGS) {
      if (f.type === "boolean") expect(typeof (f as { settingValue?: boolean }).settingValue).toBe("boolean");
      else expect((f as { settingValue?: boolean }).settingValue).toBeUndefined();
    }
  });

  it("defaults fit their own choices and ranges; optional positionals come last", () => {
    for (const name of COMMAND_NAMES) {
      const def = commandDef(name);
      for (const f of def.flags) {
        if (f.default !== undefined && f.choices) expect(f.choices, `${name} --${f.name}`).toContain(f.default);
        if (typeof f.default === "number") {
          if (f.min !== undefined) expect(f.default).toBeGreaterThanOrEqual(f.min);
          if (f.max !== undefined) expect(f.default).toBeLessThanOrEqual(f.max);
        }
      }
      const firstOptional = def.positionals.findIndex((p) => !p.required);
      if (firstOptional >= 0) expect(def.positionals.slice(firstOptional).every((p) => !p.required)).toBe(true);
      expect(def.summary.length).toBeGreaterThan(0);
    }
  });

  it("only crawl, resume, outputs and delete write", () => {
    expect(COMMAND_NAMES.filter((n) => commandDef(n).writes)).toEqual(["crawl", "resume", "outputs", "delete"]);
  });

  it("resume takes no config flags", () => {
    expect(COMMAND_TABLE.resume.flags).toHaveLength(0);
  });

  it("derives flag and positional types from the table", () => {
    expectTypeOf<CommandFlags<"crawl">["mode"]>().toEqualTypeOf<"raw" | "rendered">();
    expectTypeOf<CommandFlags<"crawl">["max-urls"]>().toEqualTypeOf<number | undefined>();
    expectTypeOf<CommandFlags<"crawl">["no-robots"]>().toEqualTypeOf<boolean>();
    expectTypeOf<CommandFlags<"rows">["limit"]>().toEqualTypeOf<number>();
    expectTypeOf<CommandPositionals<"url">>().toEqualTypeOf<{ id: string; address: string }>();
    expectTypeOf<CommandPositionals<"help">>().toEqualTypeOf<{ command: string | undefined }>();
  });
});

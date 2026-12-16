import { describe, expect, it } from "vitest";
import { refusedSwitch, switchGuardDecision } from "../../electron/switchGuardCore";

describe("refusedSwitch", () => {
  it("finds remote debugging and inspect switches, with or without a value", () => {
    for (const a of ["--remote-debugging-port=9333", "--remote-debugging-port", "--remote-debugging-pipe", "--remote-debugging-address=0.0.0.0",
      "--remote-allow-origins=*", "--inspect", "--inspect=9229", "--inspect-brk", "--inspect-publish-uid=http", "--debugger", "--js-flags=--expose-gc", "--REMOTE-DEBUGGING-PORT=1"]) {
      expect(refusedSwitch(["/opt/app/yelling-toad", a])).toBe(a);
    }
  });
  it("reads the single-dash form everywhere and the slash form on Windows only", () => {
    expect(refusedSwitch(["x", "-remote-debugging-port=1"], "linux")).toBe("-remote-debugging-port=1");
    expect(refusedSwitch(["x", "-inspect"], "linux")).toBe("-inspect");
    expect(refusedSwitch(["x", "/remote-debugging-port=1"], "win32")).toBe("/remote-debugging-port=1");
    expect(refusedSwitch(["x", "/remote-debugging-port=1"], "linux")).toBeNull();
    expect(refusedSwitch(["x", "-q", "-h"], "linux")).toBeNull();
  });
  it("lets the switches the app and the CLI use through", () => {
    const ok = ["/opt/x/yelling-toad", "--no-sandbox", "--render-host", "--headless", "--disable-gpu", "--user-data-dir=/tmp/x", "yelling-toad://open/crawler/abc", "--enable-logging"];
    expect(refusedSwitch(ok)).toBeNull();
  });
  it("ignores values that merely contain a switch name, and everything after --", () => {
    expect(refusedSwitch(["x", "--user-data-dir=/tmp/--inspect", "inspect", "--", "--inspect"])).toBeNull();
  });
});

describe("switchGuardDecision", () => {
  it("refuses only a packaged build", () => {
    expect(switchGuardDecision(["x", "--inspect"], false)).toEqual({ refuse: false });
    expect(switchGuardDecision(["x", "--remote-debugging-port=9333"], true)).toEqual({ refuse: true, arg: "--remote-debugging-port=9333" });
    expect(switchGuardDecision(["x", "--headless"], true)).toEqual({ refuse: false });
  });
});

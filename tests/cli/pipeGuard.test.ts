import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { guardStream, type GuardableStream } from "../../cli/pipeGuard";

class FakeStream extends EventEmitter {
  written: string[] = [];
  full = false;
  isTTY = false;
  columns = 80;
  write(chunk: string): boolean { this.written.push(chunk); return !this.full; }
}
const asStream = (s: FakeStream): GuardableStream => s as unknown as GuardableStream;
const epipe = (): NodeJS.ErrnoException => Object.assign(new Error("write EPIPE"), { code: "EPIPE" });

describe("guardStream", () => {
  it("passes writes through until the pipe breaks, then drops them", () => {
    const raw = new FakeStream();
    const onBroken = vi.fn();
    const out = guardStream(asStream(raw), onBroken);
    expect(out.write("a")).toBe(true);
    raw.emit("error", epipe());
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(out.write("b")).toBe(true);
    expect(raw.written).toEqual(["a"]);
  });

  it("calls onBroken once, however many EPIPE errors come", () => {
    const raw = new FakeStream();
    const onBroken = vi.fn();
    guardStream(asStream(raw), onBroken);
    raw.emit("error", epipe());
    raw.emit("error", epipe());
    raw.emit("error", Object.assign(new Error("destroyed"), { code: "ERR_STREAM_DESTROYED" }));
    expect(onBroken).toHaveBeenCalledTimes(1);
  });

  it("releases a writer waiting for drain when the pipe breaks, and answers a later wait at once", () => {
    const raw = new FakeStream();
    const out = guardStream(asStream(raw), () => {});
    const waiting = vi.fn();
    out.once?.("drain", waiting);
    expect(waiting).not.toHaveBeenCalled();
    raw.emit("error", epipe());
    expect(waiting).toHaveBeenCalledTimes(1);
    const later = vi.fn();
    out.once?.("drain", later);
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("a normal drain releases the waiter once", () => {
    const raw = new FakeStream();
    const out = guardStream(asStream(raw), () => {});
    const waiting = vi.fn();
    out.once?.("drain", waiting);
    raw.emit("drain");
    raw.emit("drain");
    expect(waiting).toHaveBeenCalledTimes(1);
  });

  it("any other stream error is still thrown, and isTTY and columns are read through", () => {
    const raw = new FakeStream();
    raw.isTTY = true;
    const out = guardStream(asStream(raw), () => {});
    expect(out.isTTY).toBe(true);
    expect(out.columns).toBe(80);
    expect(() => raw.emit("error", Object.assign(new Error("boom"), { code: "EIO" }))).toThrow("boom");
  });
});

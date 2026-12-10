import { describe, expect, it } from "vitest";
import { holdText, jobHost, moved, sourceText, tabCounts } from "../../renderer/apps/jobs/jobsModel";

describe("moved", () => {
  const ids = ["a", "b", "c"];
  it("swaps with the neighbour", () => {
    expect(moved(ids, "b", "up")).toEqual(["b", "a", "c"]);
    expect(moved(ids, "b", "down")).toEqual(["a", "c", "b"]);
  });
  it("stays put at the ends and for an unknown id, without changing the input", () => {
    expect(moved(ids, "a", "up")).toEqual(ids);
    expect(moved(ids, "c", "down")).toEqual(ids);
    expect(moved(ids, "z", "down")).toEqual(ids);
    expect(ids).toEqual(["a", "b", "c"]);
  });
});

describe("holdText", () => {
  it("says why in words", () => {
    expect(holdText("paused")).toBe("The queue is on hold because you paused a crawl.");
    expect(holdText("startup")).toBe("These jobs were waiting when the app last closed.");
    expect(holdText("manual")).toBe("The queue is on hold.");
    expect(holdText(null)).toBe("The queue is on hold.");
  });
});

describe("sourceText", () => {
  const schedules = [{ id: "s1", name: "Weekly" }];
  it("names the schedule, or says it is gone", () => {
    expect(sourceText({ source: "schedule", scheduleId: "s1" }, schedules)).toBe("From schedule: Weekly");
    expect(sourceText({ source: "schedule", scheduleId: "x" }, schedules)).toBe("From a deleted schedule");
    expect(sourceText({ source: "schedule", scheduleId: null }, schedules)).toBe("From a deleted schedule");
  });
  it("says nothing for a job added by hand", () => {
    expect(sourceText({ source: "manual", scheduleId: null }, schedules)).toBeNull();
  });
});

describe("jobHost and tabCounts", () => {
  it("takes the host, or the text when it is not an address", () => {
    expect(jobHost("https://example.com:8080/a")).toBe("example.com:8080");
    expect(jobHost("nonsense")).toBe("nonsense");
  });
  it("counts both lists", () => {
    expect(tabCounts([1, 2], [1])).toEqual({ queue: 2, schedules: 1 });
  });
});

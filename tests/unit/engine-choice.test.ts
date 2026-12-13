import { describe, expect, it } from "vitest";
import { buildEngineConfig, engineModel } from "@/server/core/engine-config";

describe("engineModel", () => {
  it("is Sonnet unless the owner picked Opus", () => {
    expect(engineModel(buildEngineConfig(new Map()).engine)).toBe("claude-sonnet-5-5");
    expect(engineModel(buildEngineConfig(new Map([["engine.model", "opus"]])).engine)).toBe("claude-opus-5-5");
  });
});

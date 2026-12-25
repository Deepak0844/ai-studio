import { describe, expect, it } from "vitest";
import { buildEngineConfig, engineModel } from "@/server/core/engine-config";
import { usdOf } from "@/server/mango/budget";

describe("engineModel", () => {
  it("is Sonnet unless the owner picked Opus", () => {
    expect(engineModel(buildEngineConfig(new Map()).engine)).toBe("claude-sonnet-5-6");
    expect(engineModel(buildEngineConfig(new Map([["engine.model", "opus"]])).engine)).toBe("claude-opus-5-6");
  });
  it("has a list price for each, Opus at twice Sonnet's (a model without a price stops the film)", () => {
    const usd = (model: "sonnet" | "opus") => usdOf(engineModel({ ...buildEngineConfig(new Map()).engine, model }), { input_tokens: 1e6, output_tokens: 1e6, cache_read_input_tokens: 1e6, cache_creation_input_tokens: 1e6 });
    expect(usd("sonnet")).toBeCloseTo(16.1, 6);
    expect(usd("opus")).toBeCloseTo(32.2, 6);
  });
});

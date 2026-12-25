import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

/** The shader three.js hands onBeforeCompile for a physical material. */
const fakeShader = () => ({ vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, { value: unknown }> });

describe.skipIf(!THREE)("surface paint presets", async () => {
  const { PRESETS, pattern } = await import("../../engine-kit/anything-3d/starter-cutaway/paint.js");
  const { cutFaceColor } = await import("../../engine-kit/anything-3d/starter-cutaway/reveal.js");
  const { section } = await import("../../engine-kit/anything-3d/starter-cutaway/machine.js");
  // A skipped describe still runs its body, so nothing here may need THREE when it is not installed.
  const f = { THREE, scene: THREE && new THREE.Scene(), renderer: { localClippingEnabled: false } };

  it("lists its presets", () => {
    expect(PRESETS).toEqual(["pores", "fibre", "wet", "spongy", "rods", "rings", "veins", "weave", "grain"]);
    expect(Object.isFrozen(PRESETS)).toBe(true);
  });

  it("every preset patches the shader", () => {
    for (const p of PRESETS) {
      const m = pattern(f, p);
      const s = fakeShader();
      m.onBeforeCompile(s);
      expect(s.fragmentShader).toContain("uFeature");
      expect(s.fragmentShader).not.toContain("#include <color_fragment>\n{");
      expect(s.fragmentShader).toContain("bumpN");
      expect(s.vertexShader).toContain("vP =");
      expect(s.uniforms.uFeature!.value).toBe(0.02);
      expect(m.userData.preset).toBe(p);
    }
  });

  it("without bump the normal stays the material's own", () => {
    const s = fakeShader();
    pattern(f, "grain", { bump: false }).onBeforeCompile(s);
    expect(s.fragmentShader).toContain("#include <normal_fragment_maps>");
    expect(s.fragmentShader).not.toMatch(/normal = bumpN/);
  });

  it("keeps its relief when a part is shown larger or smaller than life", () => {
    const m = pattern({ THREE }, PRESETS[0]!), s = { uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>", fragmentShader: "#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>" };
    m.onBeforeCompile(s);
    expect(s.vertexShader).toContain("vScale = length(modelMatrix[0].xyz);");
    expect(s.fragmentShader).toContain("uFeature * 0.15 * vScale");
  });
  it("presets compile to different programs", () => {
    expect(pattern(f, "fibre").customProgramCacheKey()).not.toBe(pattern(f, "pores").customProgramCacheKey());
    expect(pattern(f, "fibre").customProgramCacheKey()).not.toBe(pattern(f, "fibre", { bump: false }).customProgramCacheKey());
  });

  it("an unknown preset fails with its name", () => {
    expect(() => pattern(f, "marble")).toThrow(/no preset "marble"\. Presets: pores, fibre/);
  });

  it("the cut colour comes from the paint colour", () => {
    expect(cutFaceColor(pattern(f, "fibre", { color: "#b3423c" }))).toBe(cutFaceColor(new THREE.MeshStandardMaterial({ color: "#b3423c" })));
    expect(pattern(f, "fibre", { color: "#b3423c", feature: 0.01 }).userData.paint).toBe("#b3423c");
  });

  it("physical options pass through", () => {
    const m = pattern(f, "wet", { roughness: 0.7, vertexColors: true });
    expect(m.roughness).toBe(0.7);
    expect(m.vertexColors).toBe(true);
    expect(pattern(f, "wet").clearcoat).toBe(0.5);
  });

  it("a part with cutPattern gets a patterned cap that follows the part", () => {
    const root = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), pattern(f, "grain", { cut: "spongy", feature: 0.004 }));
    root.add(m);
    f.scene.add(root);
    root.updateMatrixWorld(true);
    section(f, root, { toward: [0, 0, 1] });
    const caps = f.scene.getObjectByName("cut-caps")!.children.filter((o: { name: string; userData: Record<string, unknown> }) => o.name === "cut-face" && o.userData.of === m && !o.userData.line);
    expect(caps).toHaveLength(1);
    const mat = (caps[0] as InstanceType<typeof THREE.Mesh>).material as InstanceType<typeof THREE.MeshPhysicalMaterial>;
    expect(mat.userData.preset).toBe("spongy");
    expect(mat.stencilWrite).toBe(true);
    const s = fakeShader();
    mat.onBeforeCompile(s);
    expect(s.uniforms.uFeature!.value).toBe(0.004);
    // the cap reads the pattern in the part's own space, so it does not swim when the part moves
    root.position.x = 2;
    root.updateMatrixWorld(true);
    (root.userData.section as { aim: (p: number[]) => void }).aim([2, 0, 1]);
    const frame = s.uniforms.uFrame!.value as InstanceType<typeof THREE.Matrix4>;
    expect(new THREE.Vector3(2, 0, 0).applyMatrix4(frame).x).toBeCloseTo(0, 6);
  });

  it("a place, which has no film, paints and lofts with only { THREE } (its tools object)", async () => {
    const shape = await import("../../engine-kit/anything-3d/starter-cutaway/shape.js");
    const t = { THREE };
    const m = pattern(t, "wet", { color: "#cc6666" });
    expect(m).toBeInstanceOf(THREE.MeshPhysicalMaterial);
    const g = shape.loft(t, [[0, 0, 0, 0.1], [0, 0.5, 0, 0.12], [0, 1, 0, 0.08]]);
    expect(g.attributes.position.count).toBeGreaterThan(100);
  });
});

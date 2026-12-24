import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Real three.js, as the video engine's own tests use it (installed by `npm run mango:setup`).
const three = path.resolve("engine-kit/mango/node_modules/three/build/three.module.js");
const THREE = existsSync(three) ? await import(/* @vite-ignore */ three) : null;

describe.skipIf(!THREE)("light presets and the x-ray shell", async () => {
  const { lightPreset, xrayMaterial, LIGHTS } = await import("../../engine-kit/anything-3d/starter-cutaway/looks.js");
  const { measure } = await import("../../engine-kit/anything-3d/starter-cutaway/framing.js");
  const rig = () => {
    const scene = new THREE.Scene();
    const hemi = new THREE.HemisphereLight(0xfff4e0, 0x2f434a, 0.48), sun = new THREE.DirectionalLight(0xfff0d8, 2.25), rim = new THREE.DirectionalLight(0xd9f2ff, 1.05);
    sun.position.set(-5, 9, 7);
    rim.position.set(6.5, 5, -5.5);
    scene.environmentIntensity = 0.62;
    return { scene, hemi, sun, rim };
  };

  it("names its presets", () => {
    expect(LIGHTS).toEqual(["default", "body", "product"]);
  });

  it("the body preset warms the light and keeps every position", () => {
    const l = rig();
    lightPreset(l, "body");
    expect(l.sun.color.getHex()).toBe(0xfff1e6);
    expect(l.sun.intensity).toBe(2.4);
    expect(l.rim.color.getHex()).toBe(0xcfe8ff);
    expect(l.rim.intensity).toBe(2.5);
    expect(l.hemi.color.getHex()).toBe(0xfff8f2);
    expect(l.hemi.groundColor.getHex()).toBe(0xd99a8a);
    expect(l.hemi.intensity).toBe(0.9);
    expect(l.sun.position.toArray()).toEqual([-5, 9, 7]);
    expect(l.rim.position.toArray()).toEqual([6.5, 5, -5.5]);
  });

  it("the product preset brightens reflections, and default puts today's light back", () => {
    const l = rig();
    lightPreset(l, "product");
    expect(l.sun.intensity).toBe(2.0);
    expect(l.rim.intensity).toBe(1.4);
    expect(l.hemi.groundColor.getHex()).toBe(0x8a96a3);
    expect(l.hemi.intensity).toBe(0.9);
    expect(l.scene.environmentIntensity).toBe(0.8);
    lightPreset(l, "default");
    expect(l.sun.color.getHex()).toBe(0xfff0d8);
    expect(l.sun.intensity).toBe(2.25);
    expect(l.rim.intensity).toBe(1.05);
    expect(l.hemi.intensity).toBe(0.48);
    expect(l.scene.environmentIntensity).toBe(0.62);
  });

  it("an unknown preset fails with the list", () => {
    expect(() => lightPreset(rig(), "studio")).toThrow(/no light "studio"\. Lights: default, body, product/);
  });

  it("xray is cached, see-through and edge-lit", () => {
    const m = xrayMaterial(THREE, "#ffffff");
    expect(xrayMaterial(THREE, "#ffffff")).toBe(m);
    expect(xrayMaterial(THREE, "#8fd8ff")).not.toBe(m);
    expect(m.transparent).toBe(true);
    expect(m.depthWrite).toBe(false);
    expect(m.side).toBe(THREE.DoubleSide);
    expect(m.userData.seeThrough).toBe(true);
    const s = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} };
    m.onBeforeCompile(s);
    expect(s.fragmentShader).toMatch(/diffuseColor\.a = 0\.06 \+ 0\.55 \* pow\(/);
  });

  it("the framing check sees through an xray shell", () => {
    const camera = new THREE.PerspectiveCamera(30, 9 / 16, 0.1, 500);
    camera.position.set(0, 0, 10); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
    const g = new THREE.Group(), inside = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.2), new THREE.MeshStandardMaterial());
    const shell = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 0.1), xrayMaterial(THREE, "#8fd8ff"));
    shell.position.z = 2;
    g.add(inside, shell);
    g.updateMatrixWorld(true);
    expect(measure(THREE, camera, [g], [inside], [], [], null, [])!.seen).toBeGreaterThan(0.9);
  });
});

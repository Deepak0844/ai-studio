// Surface paint by name: fine detail painted per pixel (pores, fibres, grain), with a little relief, so a living or natural
// surface never looks like smooth plastic. Pick a preset; never write shader code.
//   import { pattern } from "../app/paint.js";
//   pattern(f, preset, { color, feature, bump, cut, ...physical })   a THREE.MeshPhysicalMaterial
//   presets: pores (skin), fibre (muscle, meat, wood along), wet (wet inner skins), spongy (sponge, bread, inner bone),
//            rods (fine parallel rods), rings (growth rings, tubes round an axis), veins (marbled lines), weave (cloth),
//            grain (plain fine noise: stone, rough paint, peel)
//   feature: the size of one pore, fibre or ring in metres; about 1/50 of the part's largest side.
//   cut: the preset its cut face shows (a section of the part draws it), e.g. pattern(f, "pores", { cut: "spongy" }).

export const PRESETS = Object.freeze(["pores", "fibre", "wet", "spongy", "rods", "rings", "veins", "weave", "grain"]);

// Each reads p (object position in features: 1 = one feature) and c (the colour), and sets c and h (relief, 0 to 1).
const GLSL = {
  pores: "float pore = fbm(p); float n = fbm(p * 0.1); c *= 0.93 + 0.08 * n + 0.05 * pore; h = pore * 0.6;",
  // strands that run a short way and fade into the next, never one even set of lines round the whole part
  fibre: "float n = fbm(p * 0.06); float run = smoothstep(0.35, 0.7, fbm(p * 0.22 + 7.0)); float fib = sin(dot(p, vec3(0.55, 0.8, 0.25)) * 6.2832 + fbm(p * 0.05) * 7.0 + fbm(p * 0.3) * 9.0) * run; c *= 0.9 + 0.05 * fib + 0.16 * n; h = 0.13 * fib + n;",
  wet: "float n = fbm(p * 0.4); c *= 0.92 + 0.1 * n; h = n * 0.5;",
  spongy: "float s = fbm(p); float hole = smoothstep(0.55, 0.68, s); c = mix(c * (0.92 + 0.12 * fbm(p * 0.3)), c * 0.5, hole); h = 1.0 - hole;",
  rods: "float r = sin(p.x * 6.2832 + fbm(p * 0.15) * 4.0); c *= 0.94 + 0.05 * r + 0.05 * fbm(p * 1.5); h = 0.3 * r;",
  rings: "float r = sin(length(p.xz) * 6.2832 + fbm(p * 0.2) * 2.5); c *= 0.9 + 0.07 * r + 0.06 * fbm(p * 0.5); h = 0.3 * r;",
  veins: "float v = smoothstep(0.86, 0.97, ridge(p * 0.08)); c = mix(c * (0.92 + 0.1 * fbm(p * 0.5)), c * vec3(0.55, 0.35, 0.45), v); h = v;",
  weave: "float w = sin(p.y * 6.2832) * sin((p.x + p.z) * 6.2832); float n = fbm(p * 0.05); c *= 0.85 + 0.08 * w + 0.12 * n; h = 0.5 * w + 0.3 * n;",
  grain: "float n = fbm(p); c *= 0.88 + 0.2 * n; h = n;",
};
const EXTRA = { wet: { clearcoat: 0.5, clearcoatRoughness: 0.2, roughness: 0.3 } };

const COMMON = /* glsl */ `
varying vec3 vP;
varying float vScale;
uniform float uFeature;
float H;
float hashP(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hashP(i), hashP(i + vec3(1, 0, 0)), f.x), mix(hashP(i + vec3(0, 1, 0)), hashP(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hashP(i + vec3(0, 0, 1)), hashP(i + vec3(1, 0, 1)), f.x), mix(hashP(i + vec3(0, 1, 1)), hashP(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vnoise(p); p *= 2.03; a *= 0.5; } return s; }
float ridge(vec3 p) { return 1.0 - abs(2.0 * fbm(p) - 1.0); }
vec3 bumpN(vec3 pos, vec3 nrm, float h, float scale) {
  vec3 sx = dFdx(pos), sy = dFdy(pos); vec3 r1 = cross(sy, nrm), r2 = cross(nrm, sx);
  float det = dot(sx, r1); vec2 d = vec2(dFdx(h), dFdy(h)) * scale;
  vec3 grad = sign(det) * (d.x * r1 + d.y * r2); return normalize(abs(det) * nrm - grad);
}`;

/** A material painted with a preset. feature: the size of one detail in metres. bump: a little relief from the same
 *  pattern. cut: the preset the part's cut face shows. Other options go to MeshPhysicalMaterial.
 *  frame (kit use): a THREE.Matrix4 from world to the space the pattern is read in (a cut face reads its part's space).
 *  @param {any} f @param {string} preset
 *  @param {{ color?: string, feature?: number, bump?: boolean, cut?: string | null, frame?: any, [k: string]: any }} [options] */
export function pattern(f, preset, { color = "#cccccc", feature = 0.02, bump = true, cut = null, frame = null, ...physical } = {}) {
  const { THREE } = f;
  if (!Object.hasOwn(GLSL, preset)) throw new Error(`pattern: no preset "${preset}". Presets: ${PRESETS.join(", ")}`);
  if (cut != null && !Object.hasOwn(GLSL, cut)) throw new Error(`pattern: no preset "${cut}" for the cut face. Presets: ${PRESETS.join(", ")}`);
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.55, ...EXTRA[preset], ...physical });
  m.userData.paint = color;
  m.userData.preset = preset;
  m.userData.feature = feature;
  if (cut != null) m.userData.cutPattern = cut;
  const uniforms = { uFeature: { value: feature }, ...(frame ? { uFrame: { value: frame } } : {}) };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    const at = frame ? "vP = (uFrame * modelMatrix * vec4(transformed, 1.0)).xyz;" : "vP = transformed;";
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vP;\nvarying float vScale;${frame ? "\nuniform mat4 uFrame;" : ""}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${at}\nvScale = length(modelMatrix[0].xyz);`);
    let frag = s.fragmentShader
      .replace("#include <common>", `#include <common>\n${COMMON}\nvoid paintPattern(inout vec3 c) { vec3 p = vP / uFeature; float h = 0.0; ${GLSL[preset]} H = h; }`)
      .replace("#include <color_fragment>", "#include <color_fragment>\npaintPattern(diffuseColor.rgb);");
    if (bump) frag = frag.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = bumpN(-vViewPosition, normal, H, uFeature * 0.15 * vScale);");
    s.fragmentShader = frag;
  };
  m.customProgramCacheKey = () => `pattern:${preset}:${bump ? 1 : 0}:${frame ? 1 : 0}`;
  return m;
}

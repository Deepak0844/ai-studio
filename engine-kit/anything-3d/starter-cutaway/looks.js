// Light presets and the x-ray shell, for kit.js (f.light(name), mats.xray(hex)).
//   f.light("body")      soft warm light for skin, flesh and soft insides (stronger edge light, warm bounce)
//   f.light("product")   crisp light for metal, glass and screens (brighter reflections)
//   f.light("default")   the kit's own light
//   mats.xray(hex)       a see-through shell that glows at its edges, for an outer body you look through to its insides

export const LIGHTS = Object.freeze(["default", "body", "product"]);

const PRESET = {
  default: { sun: [0xfff0d8, 2.25], rim: [0xd9f2ff, 1.05], hemi: [0xfff4e0, 0x2f434a, 0.48], env: 0.62 },
  body: { sun: [0xfff1e6, 2.4], rim: [0xcfe8ff, 2.5], hemi: [0xfff8f2, 0xd99a8a, 0.9], env: 0.35 },
  product: { sun: [0xffffff, 2.0], rim: [0xe8f1ff, 1.4], hemi: [0xffffff, 0x8a96a3, 0.9], env: 0.8 },
};

/** Sets the colour and strength of the film's lights (never where they are: the kit's framing moves them).
 *  @param {{ scene?: any, hemi: any, sun: any, rim: any }} lights @param {string} name */
export function lightPreset(lights, name) {
  const p = PRESET[name];
  if (!Object.hasOwn(PRESET, name)) throw new Error(`light: no light "${name}". Lights: ${LIGHTS.join(", ")}`);
  lights.sun.color.setHex(p.sun[0]);
  lights.sun.intensity = p.sun[1];
  lights.rim.color.setHex(p.rim[0]);
  lights.rim.intensity = p.rim[1];
  lights.hemi.color.setHex(p.hemi[0]);
  lights.hemi.groundColor.setHex(p.hemi[1]);
  lights.hemi.intensity = p.hemi[2];
  if (lights.scene) lights.scene.environmentIntensity = p.env;
  return name;
}

const xrays = new WeakMap(); // THREE -> Map(hex -> material)

/** A see-through shell, clear where you look straight at it and glowing at its edges. One material per colour.
 *  @param {any} THREE @param {string} hex */
export function xrayMaterial(THREE, hex = "#8fd8ff") {
  if (!xrays.has(THREE)) xrays.set(THREE, new Map());
  const cache = xrays.get(THREE), key = String(hex).toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshPhysicalMaterial({ color: hex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.15, metalness: 0, clearcoat: 0.6 });
  m.userData.seeThrough = true;
  m.userData.xray = true;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      "#include <opaque_fragment>",
      "diffuseColor.a = 0.06 + 0.55 * pow(1.0 - abs(dot(normalize(normal), normalize(vViewPosition))), 2.5);\n#include <opaque_fragment>",
    );
  };
  m.customProgramCacheKey = () => "xray";
  cache.set(key, m);
  return m;
}

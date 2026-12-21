// Loading of the Blender-made glTF assets and per-material touch-ups.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export const ASSET_ROOT = new URL('../../assets/', import.meta.url);
export const assetUrl = (path) => new URL(path, ASSET_ROOT).href;

const draco = new DRACOLoader();
draco.setDecoderPath(new URL('../../vendor/three/examples/jsm/libs/draco/gltf/', import.meta.url).href);
const loader = new GLTFLoader();
loader.setDRACOLoader(draco);

export function loadGLB(path, onProgress) {
  return new Promise((resolve, reject) => {
    loader.load(assetUrl(path), resolve, (e) => {
      if (onProgress && e.lengthComputable) onProgress(e.loaded / e.total);
    }, reject);
  });
}

export async function loadJSON(path) {
  const res = await fetch(assetUrl(path));
  if (!res.ok) throw new Error(`Failed to load ${path}: ${res.status}`);
  return res.json();
}

const NO_SHADOW_CAST = /^(road|lines|kerbs|runoff|terrain|farground|water|pitlane|pit_lines|plaza|ground|decal|skyline)/;

/** Apply rendering tweaks to a loaded scene graph based on object/material names. */
export function prepareModel(root, renderer, { receive = true } = {}) {
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const lights = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name || '';
    o.castShadow = !NO_SHADOW_CAST.test(name);
    o.receiveShadow = receive;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (m.map) {
        m.map.anisotropy = aniso;
        m.map.needsUpdate = true;
      }
      const mn = m.name || '';
      if (mn === 'water') {
        m.roughness = 0.04;
        m.metalness = 0.1;
        m.envMapIntensity = 1.4;
        m.color.setRGB(0.05, 0.12, 0.17);
      }
      if (mn === 'windows' || mn === 'skyline') m.envMapIntensity = 1.3;
      if (mn === 'farground') {
        m.color.setRGB(0.55, 0.62, 0.5);
      }
      if (/^startlight_/.test(mn)) {
        o.material = m.clone();
        lights.push(o);
      }
    }
    if (name === 'farground') o.receiveShadow = false;
  });
  lights.sort((a, b) => a.name.localeCompare(b.name));
  return { lights };
}

/** Instanced trees from the props model, positioned by the circuit data. */
export function buildTrees(propsRoot, track) {
  const group = new THREE.Group();
  group.name = 'trees';
  const types = track.treeTypes;
  const counts = new Array(types.length).fill(0);
  for (const t of track.treeType) counts[t]++;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const yAxis = new THREE.Vector3(0, 1, 0);
  types.forEach((type, ti) => {
    const src = propsRoot.getObjectByName('tree_' + type);
    if (!src || !counts[ti]) return;
    const parts = [];
    src.traverse((o) => { if (o.isMesh) parts.push(o); });
    const inst = parts.map((part) => {
      const im = new THREE.InstancedMesh(part.geometry, part.material, counts[ti]);
      im.castShadow = true;
      im.receiveShadow = false;
      im.name = 'trees_' + type;
      group.add(im);
      return im;
    });
    let k = 0;
    const d = track.trees;
    for (let i = 0; i < track.treeType.length; i++) {
      if (track.treeType[i] !== ti) continue;
      p.set(d[i * 5], d[i * 5 + 1], d[i * 5 + 2]);
      const sc = d[i * 5 + 3];
      s.set(sc, sc * (0.9 + 0.2 * ((i * 7919) % 13) / 13), sc);
      q.setFromAxisAngle(yAxis, d[i * 5 + 4]);
      m.compose(p, q, s);
      for (const im of inst) im.setMatrixAt(k, m);
      k++;
    }
    for (const im of inst) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
    }
  });
  return group;
}

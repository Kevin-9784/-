// Renderer, sky, sun/shadows and image-based lighting shared by every place.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export function createRenderer(canvas, settings = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    logarithmicDepthBuffer: true, // circuits span kilometres, decals sit 1 cm above the road
    powerPreference: 'high-performance',
  });
  const maxRatio = settings.quality === 'low' ? 1 : settings.quality === 'high' ? 2 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxRatio));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.85;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = settings.quality !== 'low';
  renderer.shadowMap.type = THREE.PCFShadowMap;
  return renderer;
}

function sunVector(elevDeg, azimDeg) {
  const phi = THREE.MathUtils.degToRad(90 - elevDeg);
  const theta = THREE.MathUtils.degToRad(azimDeg);
  return new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
}

/**
 * Sky dome, fog, sun with a shadow frustum that follows a target, and an
 * environment map generated from the sky so paint and glass reflect it.
 */
export function createEnvironment(renderer, scene, opts = {}) {
  const sunElev = opts.sun_elev ?? 45;
  const sunAzim = opts.sun_azim ?? 220;
  const sunDir = sunVector(sunElev, sunAzim);

  const sky = new Sky();
  sky.scale.setScalar(20000);
  const u = sky.material.uniforms;
  const turb = opts.turbidity ?? 3.5;
  u.rayleigh.value = 1.2;
  u.mieCoefficient.value = 0.0035 * turb / 2;
  u.mieDirectionalG.value = 0.8;
  if (u.cloudCoverage) {
    u.cloudCoverage.value = opts.clouds ?? 0.35;
    u.cloudDensity.value = 0.35;
  }
  u.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // environment lighting from the sky (rendered once)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  envSky.material.uniforms.rayleigh.value = u.rayleigh.value;
  envSky.material.uniforms.mieCoefficient.value = u.mieCoefficient.value;
  envSky.material.uniforms.mieDirectionalG.value = u.mieDirectionalG.value;
  envSky.material.uniforms.sunPosition.value.copy(sunDir);
  envScene.add(envSky);
  // a ground disc so reflections show a horizon rather than sky below
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: opts.groundColor ?? 0x3d4a32 }),
  );
  ground.position.y = -5;
  envScene.add(ground);
  const envRT = pmrem.fromScene(envScene, 0.02);
  scene.environment = envRT.texture;
  scene.environmentIntensity = opts.envIntensity ?? 0.3;
  pmrem.dispose();

  const fogColor = new THREE.Color(opts.fogColor ?? 0xc4d3e0);
  scene.fog = new THREE.FogExp2(fogColor, opts.fog ?? 0.00025);
  scene.background = fogColor;

  const sun = new THREE.DirectionalLight(0xfff3e0, opts.sunIntensity ?? 3.0);
  sun.castShadow = renderer.shadowMap.enabled;
  const SH = opts.shadowSize ?? 70;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 900 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(0xcfe3ff, 0x4a5a3a, 0.2);
  scene.add(hemi);

  const texel = (2 * SH) / 2048;
  const tmp = new THREE.Vector3();
  function follow(target) {
    // snap to shadow texels so shadows do not shimmer while driving
    tmp.set(Math.round(target.x / texel) * texel, target.y, Math.round(target.z / texel) * texel);
    sun.target.position.copy(tmp);
    sun.position.copy(tmp).addScaledVector(sunDir, 400);
    sun.target.updateMatrixWorld();
  }
  return { sky, sun, sunDir, follow, hemi };
}

export function fitToWindow(renderer, camera) {
  const resize = () => {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  return resize;
}

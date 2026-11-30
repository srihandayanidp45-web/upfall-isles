import * as THREE from '../../vendor/three.module.min.js';
import { MeshBuilder } from '../world/mesh-builder.js';

// Renderer, sky, sunlight and drifting voxel clouds.

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 sunDir;
  void main() {
    float h = clamp(vDir.y * 1.15 + 0.06, 0.0, 1.0);
    vec3 col = mix(horizon, zenith, pow(h, 0.72));
    float sun = pow(clamp(dot(normalize(vDir), normalize(sunDir)), 0.0, 1.0), 220.0);
    float glow = pow(clamp(dot(normalize(vDir), normalize(sunDir)), 0.0, 1.0), 8.0) * 0.22;
    col += vec3(1.0, 0.94, 0.78) * (sun * 0.9 + glow);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createEngine(container, atlas) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    const loading = document.getElementById('loading');
    if (loading) {
      loading.innerHTML = '<div class="loading-logo">STRIDECRAFT</div><div class="loading-text">WebGL is required - please enable hardware acceleration or try another browser</div>';
    }
    throw e;
  }
  if (!renderer) {
    const loading = document.getElementById('loading');
    if (loading) {
      loading.innerHTML = '<div class="loading-logo">STRIDECRAFT</div><div class="loading-text">WebGL is required - please enable hardware acceleration or try another browser</div>';
    }
    throw new Error('WebGLRenderer creation failed');
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);
  renderer.domElement.id = 'view';

  const scene = new THREE.Scene();
  // Bright sky-blue haze that only bites far away, so distant Waystone beams
  // and the Sunspire Summit stay readable across the whole valley.
  scene.fog = new THREE.Fog(0xa8e6ff, 110, 260);

  const camera = new THREE.PerspectiveCamera(56, container.clientWidth / container.clientHeight, 0.15, 1200);
  camera.position.set(0, 40, 60);
  camera.lookAt(0, 8, 0);

  const sunDir = new THREE.Vector3(0.55, 0.8, 0.35).normalize();

  // Sky dome.
  const skyGeo = new THREE.SphereGeometry(760, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color(0x38a6ff) },
      horizon: { value: new THREE.Color(0xa8e6ff) },
      sunDir: { value: sunDir.clone() },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // Lights.
  const hemi = new THREE.HemisphereLight(0xd8f2ff, 0x5c7f3a, 0.78);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff5de, 1.85);
  sun.position.copy(sunDir).multiplyScalar(120);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 320;
  sun.shadow.camera.left = -78;
  sun.shadow.camera.right = 78;
  sun.shadow.camera.top = 78;
  sun.shadow.camera.bottom = -78;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  scene.add(sun.target);

  const amb = new THREE.AmbientLight(0xffffff, 0.22);
  scene.add(amb);

  // Blocky clouds drifting overhead.
  const cloudMat = new THREE.MeshLambertMaterial({
    map: atlas.texture,
    vertexColors: true,
    transparent: true,
    opacity: 0.94,
  });
  const cloudGroup = new THREE.Group();
    // Wide, flat, multi-lobed voxel cloud banks drifting high overhead.
  const cloudDefs = [
    [-95, 72, -70, 32, 13], [45, 82, -125, 26, 11], [125, 68, 25, 24, 10],
    [-30, 88, 95, 36, 14], [70, 74, 120, 22, 9], [-145, 76, 40, 28, 12],
    [10, 92, -30, 20, 8], [150, 86, -85, 26, 11], [-75, 70, -155, 30, 12],
    [90, 96, -20, 22, 9], [-165, 72, -10, 26, 10], [35, 80, 170, 30, 12],
    [-45, 108, -45, 34, 13], [105, 112, 65, 32, 12], [-115, 104, 125, 26, 10],
  ];
  for (const [x, y, z, w, d] of cloudDefs) {
    const b = new MeshBuilder(atlas);
    b.addBox(0, 0, 0, w, 1.8, d, 'cloud', { color: 0xffffff, seg: false });
    b.addBox(-w * 0.26, 1.4, d * 0.12, w * 0.5, 1.6, d * 0.62, 'cloud', { color: 0xf4faff, seg: false });
    b.addBox(w * 0.24, 1.1, -d * 0.14, w * 0.46, 1.4, d * 0.58, 'cloud', { color: 0xe8f3fb, seg: false });
    b.addBox(w * 0.02, 2.6, 0, w * 0.34, 1.3, d * 0.42, 'cloud', { color: 0xffffff, seg: false });
    b.addBox(-w * 0.42, -0.8, 0, w * 0.36, 1.0, d * 0.7, 'cloud', { color: 0xd6e6f4, seg: false });
    b.addBox(w * 0.42, -0.8, 0, w * 0.32, 1.0, d * 0.66, 'cloud', { color: 0xdbe9f6, seg: false });
    b.addBox(-w * 0.1, 1.9, d * 0.28, w * 0.22, 1.2, d * 0.3, 'cloud', { color: 0xfbfdff, seg: false });
    const mesh = new THREE.Mesh(b.build(), cloudMat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = ((x * 7 + z * 3) % 10) * 0.03;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    cloudGroup.add(mesh);
  }
  scene.add(cloudGroup);

  const focus = new THREE.Vector3(0, 0, 0);

  function setShadowFocus(x, z) {
    focus.set(x, 0, z);
    sun.target.position.set(x, 0, z);
    sun.position.set(x + sunDir.x * 120, sunDir.y * 120, z + sunDir.z * 120);
    sun.target.updateMatrixWorld();
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (w === 0 || h === 0) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }

  let cloudTime = 0;
  function update(dt) {
    cloudTime += dt;
    // Calm drift: ~0.15 units/sec, roughly a fifth of the old speed.
    const wrap = ((cloudTime * 0.15) % 340) - 170;
    for (const m of cloudGroup.children) {
      m.position.x = ((m.position.x - wrap) % 340 + 340) % 340 - 170;
    }
    cloudGroup.position.x = wrap;
    // Keep the sky centred on the camera so it never clips.
    sky.position.copy(camera.position);
  }

  return { renderer, scene, camera, sun, sky, setShadowFocus, resize, update, sunDir, cloudGroup };
}

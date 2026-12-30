import { spokenText } from './voices.js';
import { createDistrict, addFacade } from './district.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  WORLD_HALF,
  WORLD_SIZE,
  WATER_LEVEL,
  getElevation,
  getRiverCenterX,
} from '../sim/world.js';
import { GRID_RES } from '../sim/ecology.js';
import { getActiveExperiments, getExperimentTargetCoords } from '../sim/experiments.js';
import { getBuildingProgress } from '../sim/buildings.js';
import { WORLD_PALETTE } from './palette.js';
import { createTextureBundle, updateFootpathTexture } from './textures.js';
import {
  createMaterialLibrary,
  buildCompleteBuilding,
  createMonolithModel,
  createRiverBridge,
  createStoneBridge,
} from './models.js';
import { translateRichEntry } from '../i18n/index.js';

const MAX_CITIZENS = 128;
const MAX_WARM_LIGHTS = 6;
const MAX_SPEECH_MARKERS = 6;
const MAX_SMOKE = 48;
const MAX_FIREFLIES = 28;
const MAX_BIRDS = 24;
const MAX_DEER = 16;
const MAX_OVERLAY_SEGS = 220;

export class AgoraScene {
  constructor({ canvas, speechLayer, sim, onSelectEntity }) {
    this.canvas = canvas;
    this.speechLayer = speechLayer;
    this.sim = sim;
    this.onSelectEntity = onSelectEntity;

    this.theme = 'dark';
    this.lensMode = 'world'; // 'world' | 'social' | 'epistemic' | 'ecology'
    this.followCitizenId = null;
    this.selectedEntity = null;
    this.hidden = false;
    this.rafId = null;
    this.lastFrameMs = performance.now();
    this.simAccumulator = 0;
    this.footpathTimer = 0;
    this.wetness = 0;
    this.stoneBridgeMesh = null;
    this.reducedMotion = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;

    this.buildingMeshes = new Map();
    this.monolithMeshes = new Map();
    this.warmLights = [];
    this.rotatingParts = [];
    this.speechEls = [];
    this.pointerDownPos = { x: 0, y: 0 };
    this.raycaster = new THREE.Raycaster();
    this.pointerNdc = new THREE.Vector2();
    this.tempObj = new THREE.Object3D();
    this.tempVec = new THREE.Vector3();
    this.tempColor = new THREE.Color();
    this.tempColor2 = new THREE.Color();
    this.renderTime = 0;

    this.initRenderer();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);
    this.textures = createTextureBundle(maxAniso);
    this.mats = createMaterialLibrary(this.textures);

    this.facadeFinish = new THREE.MeshStandardMaterial({ roughness: 0.52, metalness: 0.18 });
    this.initScene();
    this.initEnvironmentMap();
    this.buildTerrain();
    this.buildHorizonLandscape();
    this.buildFootpathOverlay();
    this.buildWorldBoundary();
    this.buildCelestialSky();
    this.buildResourceMeshes();
    this.buildCitizenMeshes();
    this.buildWildlifeMeshes();
    this.buildSmokeSystem();
    this.buildPrecipitationSystems();
    this.buildFireflySystem();
    this.buildOverlayLines();
    this.buildSelectionReticle();
    this.buildEventBeacon();
    this.bindEvents();
    this.resetCamera();
    this.syncWorldVisuals(0);
    this.startLoop();
  }

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.updateSize();
  }

  initEnvironmentMap() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x28231d);
      const warmPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(24, 10),
        new THREE.MeshBasicMaterial({ color: 0xffe8c2, side: THREE.DoubleSide })
      );
      warmPanel.position.set(16, 14, 12);
      warmPanel.lookAt(0, 0, 0);
      envScene.add(warmPanel);
      const fillPanel = new THREE.Mesh(
        new THREE.PlaneGeometry(22, 12),
        new THREE.MeshBasicMaterial({ color: 0xcabaa0, side: THREE.DoubleSide })
      );
      fillPanel.position.set(-18, 10, -14);
      fillPanel.lookAt(0, 0, 0);
      envScene.add(fillPanel);
      const groundBounce = new THREE.Mesh(
        new THREE.PlaneGeometry(40, 40),
        new THREE.MeshBasicMaterial({ color: 0x5c5344, side: THREE.DoubleSide })
      );
      groundBounce.rotation.x = -Math.PI / 2;
      groundBounce.position.y = -6;
      envScene.add(groundBounce);

      this.envRT = pmrem.fromScene(envScene, 0.04);
      const envTex = this.envRT.texture;
      for (const mat of [
        this.mats.brass,
        this.mats.bronze,
        this.mats.glassWarm,
        this.mats.solarPanel,
        this.mats.monolith,
        this.mats.monolithTrim,
      ]) {
        if (mat) {
          mat.envMap = envTex;
          mat.needsUpdate = true;
        }
      }
      pmrem.dispose();
    } catch {
      // Safe no-op fallback if PMREM unsupported
    }
  }

  buildHorizonLandscape() {
    const segs = 48;
    const innerR = 54;
    const outerR = 98;
    const geo = new THREE.RingGeometry(innerR, outerR, segs, 3);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const angle = Math.atan2(z, x);
      const t = Math.max(0, Math.min(1, (r - innerR) / (outerR - innerR)));
      const ridge = (Math.sin(angle * 5) * 2.4 + Math.cos(angle * 9 + 1.1) * 1.6 + Math.sin(angle * 13) * 0.9 + 4.2) * Math.sin(t * Math.PI);
      pos.setY(i, -3.5 + ridge);
    }
    geo.computeVertexNormals();
    this.horizonMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.horizonStone,
      roughness: 0.96,
      metalness: 0.02,
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, this.horizonMat);
    mesh.receiveShadow = false;
    this.scene.add(mesh);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WORLD_PALETTE.bgDark);
    this.scene.fog = new THREE.FogExp2(WORLD_PALETTE.bgDark, 0.0072);

    const rect = this.canvas.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9;
    this.camera = new THREE.PerspectiveCamera(38, aspect, 0.5, 280);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.18;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 90;
    this.controls.panSpeed = 0.85;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.hemiLight = new THREE.HemisphereLight(
      WORLD_PALETTE.hemiSkyDay,
      WORLD_PALETTE.hemiGroundDay,
      0.92
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(WORLD_PALETTE.sunDay, 1.65);
    this.sunLight.position.set(30, 38, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 140;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0xd2be9e, 0.42);
    this.fillLight.position.set(-28, 18, -22);
    this.scene.add(this.fillLight);

    for (let i = 0; i < MAX_WARM_LIGHTS; i += 1) {
      const pl = new THREE.PointLight(WORLD_PALETTE.fire, 0, 16, 1.45);
      pl.position.set(0, 2, 0);
      this.scene.add(pl);
      this.warmLights.push(pl);
    }

    for (let i = 0; i < MAX_SPEECH_MARKERS; i += 1) {
      const el = document.createElement('div');
      el.className = 'speech-marker';
      el.style.display = 'none';
      this.speechLayer.appendChild(el);
      this.speechEls.push(el);
    }
  }

  terrainGeometry() {
    const segs = 160;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const latitude = Math.abs(this.sim.world.latitude ?? 38);
    const cGrass = new THREE.Color(latitude <= 15 ? 0x6a925a : latitude < 25 ? 0xb4a56e : latitude > 55 ? 0x7f9181 : WORLD_PALETTE.terrainGrass);
    const cMeadow = new THREE.Color(latitude < 25 ? 0xa2ac68 : WORLD_PALETTE.terrainMeadow);
    const cFertile = new THREE.Color(WORLD_PALETTE.terrainFertile);
    const cOchre = new THREE.Color(WORLD_PALETTE.terrainOchre);
    const cRock = new THREE.Color(WORLD_PALETTE.terrainRock);
    const cBank = new THREE.Color(WORLD_PALETTE.terrainRiverBank);
    const cEdge = new THREE.Color(WORLD_PALETTE.terrainEdge);
    const cContour = new THREE.Color(WORLD_PALETTE.terrainContour);

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getElevation(x, z, this.sim.seed);
      pos.setY(i, y);

      const edgeDist = WORLD_HALF - Math.max(Math.abs(x), Math.abs(z));
      const riverDist = Math.abs(x - getRiverCenterX(z));

      c.copy(cGrass);
      if (y > 1.0) c.lerp(cMeadow, Math.min(1, (y - 1.0) * 1.4));
      if (y > 1.45) c.lerp(cOchre, Math.min(1, (y - 1.45) * 1.5));
      if (y > 2.15) c.lerp(cRock, Math.min(1, (y - 2.15) * 1.6));
      if (riverDist < 7.2) c.lerp(cFertile, Math.max(0, 1 - (riverDist - 3.2) / 4.0) * 0.85);
      if (riverDist < 3.5) c.lerp(cBank, Math.max(0, 1 - (riverDist - 1.8) / 1.7) * 0.92);
      if (edgeDist < 2.8) c.lerp(cEdge, Math.max(0, 1 - edgeDist / 2.8) * 0.88);

      if (y > 0.35 && edgeDist > 1.8) {
        const mod = Math.abs(((y / 0.55) % 1) - 0.5);
        if (mod > 0.468) c.lerp(cContour, 0.24);
      }

      const shade = 0.92 + Math.min(0.14, Math.max(-0.1, (y - 0.5) * 0.065));
      colors[i * 3] = Math.min(1, c.r * shade);
      colors[i * 3 + 1] = Math.min(1, c.g * shade);
      colors[i * 3 + 2] = Math.min(1, c.b * shade);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    return geo;
  }

  buildTerrain() {
    const geo = this.terrainGeometry();
    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xffffff,
      map: this.textures.terrain,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: false,
    });
    this.terrainMesh = new THREE.Mesh(geo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    // Tiered exhibition plinth
    const plinthUpper = new THREE.Mesh(
      new THREE.BoxGeometry(WORLD_SIZE + 1.4, 2.2, WORLD_SIZE + 1.4),
      new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.boundaryWall, roughness: 0.86, metalness: 0.08 })
    );
    plinthUpper.position.y = -1.65;
    plinthUpper.receiveShadow = true;
    this.scene.add(plinthUpper);

    const plinthLower = new THREE.Mesh(
      new THREE.BoxGeometry(WORLD_SIZE + 2.8, 0.9, WORLD_SIZE + 2.8),
      new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.boundaryPlinth, roughness: 0.78, metalness: 0.14 })
    );
    plinthLower.position.y = -3.15;
    this.scene.add(plinthLower);

    // Mineral river plane
    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE - 0.3, WORLD_SIZE - 0.3, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.water,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.045,
      roughness: 0.28,
      metalness: 0.22,
      envMap: this.envRT ? this.envRT.texture : null,
      envMapIntensity: 0.95,
      transparent: true,
      opacity: 0.92,
    });
    this.textures.waterBump.repeat.set(14, 23);
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = WATER_LEVEL;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // South timber footbridge
    const bridgeZ = 2;
    const bridgeX = getRiverCenterX(bridgeZ);
    this.scene.add(createRiverBridge(bridgeX, bridgeZ, WATER_LEVEL, this.mats));
  }

  buildFootpathOverlay() {
    const segs = 48;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, getElevation(x, z, this.sim.seed) + 0.035);
    }
    geo.computeVertexNormals();
    this.footpathMat = new THREE.MeshBasicMaterial({
      map: this.textures.footpath,
      transparent: true,
      depthWrite: false,
      opacity: 0.92,
    });
    this.footpathMesh = new THREE.Mesh(geo, this.footpathMat);
    this.scene.add(this.footpathMesh);
  }

  buildWorldBoundary() {
    const group = new THREE.Group();
    const wallMat = this.mats.stoneDark;
    const capMat = this.mats.stone;
    const brassMat = this.mats.brass;

    const h = 1.65;
    const thick = 0.72;
    const sides = [
      { x: 0, z: -WORLD_HALF, w: WORLD_SIZE + thick, d: thick, alongX: true },
      { x: 0, z: WORLD_HALF, w: WORLD_SIZE + thick, d: thick, alongX: true },
      { x: -WORLD_HALF, z: 0, w: thick, d: WORLD_SIZE + thick, alongX: false },
      { x: WORLD_HALF, z: 0, w: thick, d: WORLD_SIZE + thick, alongX: false },
    ];
    for (const s of sides) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(s.w, h, s.d), wallMat);
      wall.position.set(s.x, h * 0.5 - 0.1, s.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.18, 0.18, s.d + 0.18), capMat);
      cap.position.set(s.x, h - 0.04, s.z);
      cap.castShadow = true;
      cap.receiveShadow = true;
      group.add(cap);

      const rule = new THREE.Mesh(
        new THREE.BoxGeometry(s.alongX ? s.w - 0.6 : 0.08, 0.06, s.alongX ? 0.08 : s.d - 0.6),
        brassMat
      );
      rule.position.set(s.x, h + 0.06, s.z);
      group.add(rule);

      for (let off = -30; off <= 30; off += 12) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(s.alongX ? 0.55 : 0.96, h + 0.28, s.alongX ? 0.96 : 0.55), capMat);
        pil.position.set(s.alongX ? off : s.x, h * 0.5, s.alongX ? s.z : off);
        pil.castShadow = true;
        pil.receiveShadow = true;
        group.add(pil);
      }
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.8, 1.5), wallMat);
        base.position.set(sx * WORLD_HALF, 0.35, sz * WORLD_HALF);
        base.castShadow = true;
        group.add(base);
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.05, 3.0, 1.05), capMat);
        pylon.position.set(sx * WORLD_HALF, 2.0, sz * WORLD_HALF);
        pylon.castShadow = true;
        group.add(pylon);
        const fin = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), brassMat);
        fin.position.set(sx * WORLD_HALF, 3.85, sz * WORLD_HALF);
        group.add(fin);
      }
    }
    this.scene.add(group);
  }

  buildCelestialSky() {
    // Sun disc
    this.sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 16, 12),
      new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.sunDisc })
    );
    this.scene.add(this.sunDisc);

    // Moon disc
    this.moonDisc = new THREE.Mesh(
      new THREE.SphereGeometry(1.25, 14, 10),
      new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.moonDisc })
    );
    this.scene.add(this.moonDisc);

    // Warm starfield fading in at dusk/night
    const starCount = 180;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i += 1) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42 + 0.08;
      const r = 105 + Math.random() * 25;
      starPos[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r + 14;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: WORLD_PALETTE.starWarm,
      size: 0.75,
      transparent: true,
      opacity: 0.0,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.starField);

    // 8 sculpted matte cloud clusters drifting with wind
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.cloudLight,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.58,
    });
    this.clouds = [];
    for (let i = 0; i < 8; i += 1) {
      const g = new THREE.Group();
      const p1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), this.cloudMat);
      p1.scale.set(3.2 + i % 3, 0.72, 1.95);
      const p2 = new THREE.Mesh(p1.geometry, this.cloudMat);
      p2.scale.set(1.9, 0.96, 1.52);
      p2.position.set(0.9, 0.55, 0.2);
      const p3 = new THREE.Mesh(p1.geometry, this.cloudMat);
      p3.scale.set(1.6, 0.8, 1.3);
      p3.position.set(-1.5, 0.35, -0.3);
      g.add(p1, p2, p3);
      g.position.set((i - 4) * 12, 22 + (i % 3) * 2.6, ((i * 19) % 60) - 30);
      this.scene.add(g);
      this.clouds.push(g);
    }
  }

  buildResourceMeshes() {
    const cap = 160;
    this.matTrunk = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.trunk, map: this.textures.timber, roughness: 0.9 });
    this.matLeaf1 = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliageDark, roughness: 0.86 });
    this.matLeaf2 = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliageMid, roughness: 0.84 });
    this.matLeaf3 = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliageLight, roughness: 0.82 });
    this.matFood = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foodBush, roughness: 0.85 });
    const matBerry = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foodBerry, roughness: 0.55 });
    const matStone = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.stone, map: this.textures.stone, roughness: 0.88 });
    const matOre = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.ore, roughness: 0.5, metalness: 0.5 });
    const matOreVein = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.oreVein, roughness: 0.3, metalness: 0.78 });
    const matShadow = new THREE.MeshBasicMaterial({
      map: this.textures.shadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });

    const shadowPlane = new THREE.PlaneGeometry(2.1, 2.1);
    shadowPlane.rotateX(-Math.PI / 2);

    this.resMeshes = {
      woodTrunk: new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.19, 1.05, 10), this.matTrunk, cap),
      woodTier1: new THREE.InstancedMesh(new THREE.ConeGeometry(0.84, 1.25, 10), this.matLeaf1, cap),
      woodTier2: new THREE.InstancedMesh(new THREE.ConeGeometry(0.64, 1.12, 10), this.matLeaf2, cap),
      woodTier3: new THREE.InstancedMesh(new THREE.ConeGeometry(0.42, 0.92, 10), this.matLeaf3, cap),
      woodShadow: new THREE.InstancedMesh(shadowPlane, matShadow, cap),
      foodBush: new THREE.InstancedMesh(new THREE.SphereGeometry(0.48, 10, 8), this.matFood, cap),
      foodBush2: new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8), this.matLeaf2, cap),
      foodBerry: new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), matBerry, cap),
      stone: new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.62, 1), matStone, cap),
      stoneSub: new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.38, 1), matStone, cap),
      ore: new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.6, 1), matOre, cap),
      oreVein: new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.24, 0), matOreVein, cap),
    };

    for (const [key, mesh] of Object.entries(this.resMeshes)) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = key !== 'woodShadow';
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    }
  }

  buildCitizenMeshes() {
    this.poses = new WeakMap();
    const profile = [
      new THREE.Vector2(0, 0.39), new THREE.Vector2(0.145, 0.40),
      new THREE.Vector2(0.13, 0.56), new THREE.Vector2(0.165, 0.72),
      new THREE.Vector2(0.145, 0.78), new THREE.Vector2(0.082, 0.84),
      new THREE.Vector2(0.07, 0.89), new THREE.Vector2(0, 0.89),
    ];
    const bodyGeo = new THREE.LatheGeometry(profile, 14);
    bodyGeo.scale(1,1,0.78);
    const trousers = new THREE.MeshStandardMaterial({ color:0x393631, roughness:0.87 });
    const legGeo = new THREE.CapsuleGeometry(0.064,0.34,4,8);
    legGeo.translate(0,-0.17,0);
    this.legs = new THREE.InstancedMesh(legGeo, trousers, MAX_CITIZENS*2);
    this.legs.castShadow = true;
    this.legs.frustumCulled = false;
    this.scene.add(this.legs);
    const hairGeo = new THREE.SphereGeometry(0.147,12,8,0,Math.PI*2,0,1.26);
    hairGeo.translate(0,0.995,-0.014);
    this.hair = new THREE.InstancedMesh(hairGeo,new THREE.MeshStandardMaterial(),MAX_CITIZENS);
    this.hair.frustumCulled = false;
    this.scene.add(this.hair);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 });
    this.citizenBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_CITIZENS);
    this.citizenBodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenBodies.castShadow = true;
    this.citizenBodies.receiveShadow = true;
    this.citizenBodies.frustumCulled = false;
    this.scene.add(this.citizenBodies);

    const mantleGeo = new THREE.CylinderGeometry(0.11, 0.177, 0.12, 14);
    mantleGeo.translate(0, 0.74, 0);
    const mantleMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.06 });
    this.citizenMantles = new THREE.InstancedMesh(mantleGeo, mantleMat, MAX_CITIZENS);
    this.citizenMantles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenMantles.castShadow = true;
    this.citizenMantles.frustumCulled = false;
    this.scene.add(this.citizenMantles);

    const headGeo = new THREE.SphereGeometry(0.14, 14, 12);
    headGeo.translate(0, 0.99, 0);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62 });
    this.citizenHeads = new THREE.InstancedMesh(headGeo, headMat, MAX_CITIZENS);
    this.citizenHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenHeads.castShadow = true;
    this.citizenHeads.frustumCulled = false;
    this.scene.add(this.citizenHeads);

    // Articulated arms (swinging during walk, gesturing on debate/build/experiment)
    const armGeo = new THREE.CapsuleGeometry(0.05, 0.28, 4, 8);
    armGeo.translate(0, -0.14, 0);
    const armMat = new THREE.MeshStandardMaterial({ roughness: 0.74, metalness: 0.06 });
    this.citizenLeftArms = new THREE.InstancedMesh(armGeo, armMat, MAX_CITIZENS);
    this.citizenLeftArms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenLeftArms.castShadow = true;
    this.citizenLeftArms.frustumCulled = false;
    this.scene.add(this.citizenLeftArms);

    this.citizenRightArms = new THREE.InstancedMesh(armGeo, armMat, MAX_CITIZENS);
    this.citizenRightArms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenRightArms.castShadow = true;
    this.citizenRightArms.frustumCulled = false;
    this.scene.add(this.citizenRightArms);

    // Carried resource cargo crate
    const cargoGeo = new THREE.BoxGeometry(0.24, 0.2, 0.22);
    const cargoMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.14 });
    this.citizenCargo = new THREE.InstancedMesh(cargoGeo, cargoMat, MAX_CITIZENS);
    this.citizenCargo.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenCargo.castShadow = true;
    this.citizenCargo.frustumCulled = false;
    this.scene.add(this.citizenCargo);

    // Faction crest diamond
    const pipGeo = new THREE.OctahedronGeometry(0.085, 0);
    pipGeo.translate(0, 1.28, 0);
    const pipMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.5 });
    this.citizenPips = new THREE.InstancedMesh(pipGeo, pipMat, MAX_CITIZENS);
    this.citizenPips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenPips.frustumCulled = false;
    this.scene.add(this.citizenPips);

    // Contact shadow
    const shGeo = new THREE.PlaneGeometry(0.85, 0.85);
    shGeo.rotateX(-Math.PI / 2);
    shGeo.translate(0, 0.03, 0);
    const shMat = new THREE.MeshBasicMaterial({
      map: this.textures.shadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    });
    this.citizenShadows = new THREE.InstancedMesh(shGeo, shMat, MAX_CITIZENS);
    this.citizenShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenShadows.frustumCulled = false;
    this.scene.add(this.citizenShadows);

    // Speaker overhead brass halo (visible in Social lens)
    this.speakerHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.03, 8, 28),
      this.mats.brass
    );
    this.speakerHalo.rotation.x = Math.PI * 0.5;
    this.speakerHalo.visible = false;
    this.scene.add(this.speakerHalo);

    this.citizenIndexMap = [];
  }

  buildWildlifeMeshes() {
    // Birds (flapping wings)
    const birdBodyMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.birdBody, roughness: 0.8 });
    const birdWingMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.birdWing, roughness: 0.85, side: THREE.DoubleSide });
    this.birdBodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.07, 0.34), birdBodyMat, MAX_BIRDS);
    const wingGeo = new THREE.BoxGeometry(0.42, 0.022, 0.12);
    wingGeo.translate(0.21, 0, 0);
    this.birdWingL = new THREE.InstancedMesh(wingGeo, birdWingMat, MAX_BIRDS);
    this.birdWingR = new THREE.InstancedMesh(wingGeo, birdWingMat, MAX_BIRDS);
    for (const m of [this.birdBodies, this.birdWingL, this.birdWingR]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
    }

    // Grazing deer herds
    const deerMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.deerBody, roughness: 0.86 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.deerAntler, roughness: 0.72 });
    const deerBodyGeo = new THREE.BoxGeometry(0.34, 0.36, 0.76);
    deerBodyGeo.translate(0, 0.42, 0);
    this.deerBodies = new THREE.InstancedMesh(deerBodyGeo, deerMat, MAX_DEER);
    this.deerBodies.castShadow = true;

    const deerHeadGeo = new THREE.BoxGeometry(0.22, 0.22, 0.3);
    deerHeadGeo.translate(0, 0.72, 0.42);
    this.deerHeads = new THREE.InstancedMesh(deerHeadGeo, antlerMat, MAX_DEER);
    this.deerHeads.castShadow = true;
    for (const m of [this.deerBodies, this.deerHeads]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
    }
  }

  buildSmokeSystem() {
    this.smokeState = [];
    for (let i = 0; i < MAX_SMOKE; i += 1) {
      this.smokeState.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        age: Math.random() * 4,
        life: 3.5 + Math.random() * 2,
      });
    }
    const geo = new THREE.DodecahedronGeometry(0.22, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: WORLD_PALETTE.smokeWarm,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(geo, mat, MAX_SMOKE);
    this.smokeMesh.count = 0;
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.smokeMesh);
  }

  buildPrecipitationSystems() {
    // Rain streaks
    const count = 300;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i += 1) {
      const rx = (Math.random() - 0.5) * 66;
      const rz = (Math.random() - 0.5) * 66;
      const ry = Math.random() * 26;
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.14;
      positions[i * 6 + 4] = ry - 1.35;
      positions[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.rainLines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0xc2b9a8, transparent: true, opacity: 0.36 })
    );
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Seasonal floating motes (autumn leaves / winter snow)
    const moteCount = 140;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i += 1) {
      motePos[i * 3] = (Math.random() - 0.5) * 72;
      motePos[i * 3 + 1] = Math.random() * 20;
      motePos[i * 3 + 2] = (Math.random() - 0.5) * 72;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    this.seasonalMoteMat = new THREE.PointsMaterial({
      color: WORLD_PALETTE.snowFlake,
      size: 0.35,
      transparent: true,
      opacity: 0.72,
    });
    this.seasonalMotes = new THREE.Points(moteGeo, this.seasonalMoteMat);
    this.seasonalMotes.visible = false;
    this.scene.add(this.seasonalMotes);
  }

  buildFireflySystem() {
    const pos = new Float32Array(MAX_FIREFLIES * 3);
    this.fireflySeeds = [];
    for (let i = 0; i < MAX_FIREFLIES; i += 1) {
      const z = (Math.random() - 0.5) * 58;
      const side = i % 2 === 0 ? 1 : -1;
      const x = getRiverCenterX(z) + side * (2.8 + Math.random() * 3.8);
      const y = getElevation(x, z, this.sim.seed) + 0.55 + Math.random() * 1.1;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      this.fireflySeeds.push({ x, y, z, phase: Math.random() * Math.PI * 2 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: WORLD_PALETTE.fireflyGlow,
      size: 0.34,
      transparent: true,
      opacity: 0.0,
    });
    this.fireflies = new THREE.Points(geo, this.fireflyMat);
    this.scene.add(this.fireflies);
  }

  buildOverlayLines() {
    const pos = new Float32Array(MAX_OVERLAY_SEGS * 6);
    const col = new Float32Array(MAX_OVERLAY_SEGS * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
    });
    this.overlayLines = new THREE.LineSegments(geo, mat);
    this.overlayLines.visible = false;
    this.scene.add(this.overlayLines);
  }

  buildSelectionReticle() {
    const geo = new THREE.RingGeometry(0.58, 0.7, 36);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: WORLD_PALETTE.boundaryLine,
      side: THREE.DoubleSide,
    });
    this.reticle = new THREE.Mesh(geo, mat);
    this.reticle.visible = false;
    this.scene.add(this.reticle);
  }

  buildEventBeacon() {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(2.6, 2.85, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.eventBeaconRingMat = new THREE.MeshBasicMaterial({
      color: WORLD_PALETTE.brass,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    const ring = new THREE.Mesh(ringGeo, this.eventBeaconRingMat);
    group.add(ring);

    this.eventBeaconLanternMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.brass,
      emissive: WORLD_PALETTE.fire,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      metalness: 0.25,
    });
    const postGeo = new THREE.BoxGeometry(0.14, 0.75, 0.14);
    const capGeo = new THREE.BoxGeometry(0.24, 0.22, 0.24);
    const offsets = [[2.0, 2.0], [-2.0, 2.0], [2.0, -2.0], [-2.0, -2.0]];
    for (const [ox, oz] of offsets) {
      const post = new THREE.Mesh(postGeo, this.mats.bronze);
      post.position.set(ox, 0.375, oz);
      group.add(post);
      const lantern = new THREE.Mesh(capGeo, this.eventBeaconLanternMat);
      lantern.position.set(ox, 0.86, oz);
      group.add(lantern);
    }
    group.visible = false;
    this.eventBeacon = group;
    this.scene.add(group);
  }

  createBuildingGroup(b) {
    const group = new THREE.Group();
    group.userData = { kind: 'building', id: b.id, type: b.type };

    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(b.radius * 1.48, 0.2, b.radius * 1.48),
      this.mats.stoneDark
    );
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    group.add(pad);

    const stakeGroup = new THREE.Group();
    stakeGroup.name = 'stage_blueprint';
    const stakeGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.72, 8);
    const off = b.radius * 0.68;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const s = new THREE.Mesh(stakeGeo, this.mats.brass);
        s.position.set(sx * off, 0.36, sz * off);
        s.castShadow = true;
        stakeGroup.add(s);
      }
    }
    group.add(stakeGroup);

    const scafGroup = new THREE.Group();
    scafGroup.name = 'stage_scaffolding';
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.75, 0.1), this.mats.timber);
        post.position.set(sx * off * 0.85, 0.88, sz * off * 0.85);
        post.castShadow = true;
        scafGroup.add(post);
      }
    }
    for (const by of [0.7, 1.45]) {
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(off * 1.78, 0.08, 0.08), this.mats.timberDark);
      b1.position.set(0, by, off * 0.85);
      scafGroup.add(b1);
      const b2 = b1.clone();
      b2.position.z = -off * 0.85;
      scafGroup.add(b2);
    }
    group.add(scafGroup);

    const doneGroup = new THREE.Group();
    doneGroup.name = 'stage_complete';
    buildCompleteBuilding(doneGroup, b, this.mats, this.rotatingParts);
    addFacade(doneGroup, b.type, this.facadeFinish);
    group.add(doneGroup);

    group.position.set(b.x, b.y, b.z);
    return group;
  }

  // Interpolate the fixed-step simulation without mutating decision state.
  displayPose(c) {
    const pose = this.poses.get(c);
    if (!pose || this.sim.paused || this.reducedMotion || this.sim.speed > 5) return c;
    const t = Math.min(1,this.simAccumulator / 0.25);
    for (const k of ['x','y','z','walkPhase']) pose.view[k] = THREE.MathUtils.lerp(pose[k], c[k], t);
    return pose.view;
  }

  refreshTerrain() {
    this.terrainMesh.geometry.dispose();
    this.terrainMesh.geometry = this.terrainGeometry();
    const path = this.footpathMesh.geometry;
    const pos = path.attributes.position;
    for (let i=0; i<pos.count; i++) {
      pos.setY(i, getElevation(pos.getX(i), pos.getZ(i), this.sim.seed) + 0.035);
    }
    pos.needsUpdate = true;
    path.computeVertexNormals();
    path.computeBoundingSphere();
    this.footpathTimer = 2;
    for (const point of this.fireflySeeds) point.y = getElevation(point.x,point.z,this.sim.seed) + 1;
    this.rotatingParts.length = 0;
    for (const map of [this.buildingMeshes, this.monolithMeshes]) {
      for (const obj of map.values()) {
        obj.removeFromParent();
        obj.traverse(child => {
          child.geometry?.dispose();
          if (child.isInstancedMesh) child.dispose();
        });
      }
      map.clear();
    }
  }

  syncWorldVisuals(dt) {
    const sim = this.sim;
    const motionMult = this.reducedMotion ? 0.15 : 1.0;
    if (!sim.paused) this.renderTime += dt;

    // 1. River flow animation
    if (!sim.paused && this.textures.waterBump) {
      this.textures.waterBump.offset.y += dt * 0.06 * Math.min(3, sim.speed) * motionMult;
      this.textures.waterBump.offset.x += dt * 0.015 * motionMult;
    }

    // 2. Solar cycle, declination, celestial sky & atmospheric lighting
    const angle = sim.world.dayProgress * Math.PI * 2;
    const dec = sim.world.solarDeclination || 0;
    const sunY = Math.sin(angle) + dec * 0.35;
    const daylight = Math.max(0, Math.min(1, (sunY + 0.18) / 0.85));
    const dusk = Math.max(0, 1 - Math.abs(sunY) * 3.2);

    const sunX = Math.cos(angle) * 58;
    const sunPosY = Math.max(10, sunY * 46 + 14);
    const sunZ = 24 - dec * 22;
    this.sunLight.position.set(sunX, sunPosY, sunZ);

    this.sunDisc.position.set(Math.cos(angle) * 68, sunY * 48 + 8, 32 - dec * 28);
    this.sunDisc.visible = sunY > -0.25;
    this.moonDisc.position.set(-Math.cos(angle) * 64, -sunY * 42 + 12, -26 + dec * 18);
    this.moonDisc.visible = daylight < 0.55;

    const isStorm = sim.world.weather === 'storm';
    const isRain = sim.world.weather === 'rain';
    const weatherDim = isStorm ? 0.56 : isRain ? 0.76 : 1.0;

    if (this.district?.world !== sim.world) {
      if (this.district) this.refreshTerrain();
      this.district?.dispose();
      this.district = createDistrict(this.scene, sim.world);
      const latitude = Math.abs(sim.world.latitude ?? 38);
      this.waterMat.color.setHex(latitude < 25 ? 0x327e78 : latitude > 55 ? 0x587584 : 0x426e69);
      this.terrainMat.color.setHex(0xffffff);
      this.matLeaf2.color.setHex(WORLD_PALETTE.foliageMid);
      for (const [j,mesh] of [this.resMeshes.woodTier1,this.resMeshes.woodTier2,this.resMeshes.woodTier3].entries()) {
        mesh.geometry.dispose();
        mesh.geometry = latitude <= 35
          ? new THREE.IcosahedronGeometry([0.87,0.73,0.49][j],1)
          : new THREE.ConeGeometry([0.84,0.64,0.42][j],[1.25,1.12,0.92][j],10);
      }
      this.wetness = isStorm || isRain ? 1 : 0;
    }
    const power = THREE.MathUtils.clamp((sim.society?.gridStability ?? 100) / 100, 0, 1);
    const elapsed = sim.paused ? 0 : dt * Math.min(3, sim.speed) * motionMult;
    const wet = isStorm || isRain;
    this.wetness = THREE.MathUtils.damp(this.wetness, wet ? 1 : 0, wet ? 1.2 : 0.13, elapsed);
    this.district.update(elapsed, daylight, power, this.wetness, this.matLeaf2.color);
    this.scene.fog.density = 0.006 + this.wetness * 0.009 + dusk * 0.003;
    this.waterMat.roughness = 0.39 + this.wetness * 0.17;
    this.waterMat.bumpScale = 0.12 + this.wetness * 0.17;
    this.waterMat.envMapIntensity = 0.48 + 0.22 * daylight;
    this.mats.asphalt.roughness = 0.91 - this.wetness * 0.68;
    this.terrainMat.roughness = 0.94 - this.wetness * 0.26;
    this.hemiLight.color.setHex(0xaca694).lerp(this.tempColor2.setHex(0xfff9ef), daylight);
    this.fillLight.intensity = 0.28 + 0.46 * daylight;
    this.sunLight.intensity = (0.27 + daylight * 2.18) * weatherDim;
    this.tempColor.setHex(WORLD_PALETTE.sunDay).lerp(new THREE.Color(WORLD_PALETTE.sunDusk), dusk * 0.78);
    if (daylight < 0.15) this.tempColor.setHex(WORLD_PALETTE.sunNight);
    this.sunLight.color.copy(this.tempColor);
    this.hemiLight.intensity = (0.64 + daylight * 0.85) * weatherDim;

    this.starMat.opacity = Math.max(0, (0.38 - daylight) * 2.2) * (isStorm ? 0.25 : 1.0);

    const bgHex = this.theme === 'paper' ? WORLD_PALETTE.bgPaper : WORLD_PALETTE.bgDark;
    this.tempColor.setHex(bgHex);
    if (this.theme === 'dark') {
      this.tempColor.lerp(new THREE.Color(0x0b0a08), (1 - daylight) * 0.55);
    } else {
      this.tempColor.lerp(new THREE.Color(0xd5ccbb), (1 - daylight) * 0.42);
    }
    this.scene.background.copy(this.tempColor);
    this.scene.fog.color.copy(this.tempColor);
    if (this.horizonMat) {
      this.horizonMat.color.setHex(this.theme === 'paper' ? WORLD_PALETTE.horizonPaper : WORLD_PALETTE.horizonStone);
    }


    // 3. Seasonal foliage & subtle winter frost tint
    const season = sim.world.season || 'spring';
    const foliageTargetHex = season === 'autumn'
      ? WORLD_PALETTE.seasonAutumnFoliage
      : season === 'winter'
        ? WORLD_PALETTE.seasonWinterFoliage
        : season === 'summer'
          ? WORLD_PALETTE.seasonSummerFoliage
          : WORLD_PALETTE.seasonSpringFoliage;
    const lerpF = Math.min(1, dt * 0.8 + 0.02);
    this.tempColor2.setHex(foliageTargetHex);
    this.matLeaf2.color.lerp(this.tempColor2, lerpF);
    this.tempColor2.setHex(season === 'winter' ? WORLD_PALETTE.seasonWinterGround : 0xffffff);
    this.terrainMat.color.lerp(this.tempColor2, lerpF * 0.55);

    // 4. Clouds drifting with wind
    const cloudHex = isStorm || isRain ? WORLD_PALETTE.cloudStorm : WORLD_PALETTE.cloudLight;
    this.cloudMat.color.lerp(this.tempColor2.setHex(cloudHex), 0.05);
    this.cloudMat.opacity = isStorm ? 0.56 : isRain ? 0.42 : 0.29;
    const wx = sim.world.windX || 0.5;
    const wz = sim.world.windZ || 0.2;
    for (let i = 0; i < this.clouds.length; i += 1) {
      const cl = this.clouds[i];
      // Keep foreground clouds out of the inspection view.
      cl.visible = cl.position.y > this.camera.position.y + 3 ||
        cl.position.distanceTo(this.camera.position) > this.camera.position.distanceTo(this.controls.target) + 6;
      if (!sim.paused) {
        cl.position.x += wx * dt * 1.15 * motionMult;
        cl.position.z += wz * dt * 1.15 * motionMult;
        if (cl.position.x > 52) cl.position.x = -52;
        if (cl.position.x < -52) cl.position.x = 52;
        if (cl.position.z > 52) cl.position.z = -52;
        if (cl.position.z < -52) cl.position.z = 52;
      }
    }

    // 5. Footpath & ecology overlay refresh every ~1.5s
    this.footpathTimer += dt;
    if (this.footpathTimer >= 1.5) {
      this.footpathTimer = 0;
      updateFootpathTexture(
        this.textures.footpath,
        sim.world.trafficGrid,
        sim.world.fertilityGrid,
        GRID_RES,
        this.lensMode === 'ecology'
      );
    }

    // 6. Precipitation (rain, autumn leaves, winter snow)
    this.rainLines.visible = isRain || isStorm;
    if (this.rainLines.visible && !sim.paused) {
      const pos = this.rainLines.geometry.attributes.position;
      const fall = (isStorm ? 26 : 16) * dt * motionMult;
      for (let i = 0; i < pos.count; i += 2) {
        let y = pos.getY(i) - fall;
        if (y < 0) y = 26;
        pos.setY(i, y);
        const length = isStorm ? 1.8 : 1.2;
        pos.setXYZ(i + 1, pos.getX(i) + wx * length * 0.42, y - length,
          pos.getZ(i) + wz * length * 0.42);
      }
      pos.needsUpdate = true;
    }

    const showMotes = season === 'autumn' || season === 'winter';
    this.seasonalMotes.visible = showMotes;
    if (showMotes) {
      this.seasonalMoteMat.color.setHex(season === 'winter' ? WORLD_PALETTE.snowFlake : WORLD_PALETTE.autumnLeaf);
      this.seasonalMoteMat.size = season === 'winter' ? 0.36 : 0.28;
      if (!sim.paused) {
        const mp = this.seasonalMotes.geometry.attributes.position;
        for (let i = 0; i < mp.count; i += 1) {
          let x = mp.getX(i) + wx * dt * 1.4 * motionMult;
          let y = mp.getY(i) - (season === 'winter' ? 2.2 : 1.5) * dt * motionMult;
          let z = mp.getZ(i) + wz * dt * 1.4 * motionMult;
          if (y < 0) y = 20;
          if (x > 36) x = -36;
          if (x < -36) x = 36;
          if (z > 36) z = -36;
          if (z < -36) z = 36;
          mp.setXYZ(i, x, y, z);
        }
        mp.needsUpdate = true;
      }
    }

    // 7. Fireflies along river at dusk/night in spring/summer
    const fireflyVis = (season === 'spring' || season === 'summer') && daylight < 0.45 && !isStorm;
    this.fireflyMat.opacity = fireflyVis ? Math.min(0.9, (0.45 - daylight) * 2.4) : 0;
    if (fireflyVis) {
      const fp = this.fireflies.geometry.attributes.position;
      for (let i = 0; i < this.fireflySeeds.length; i += 1) {
        const sd = this.fireflySeeds[i];
        const t = sim.simTime * 1.3 + sd.phase;
        fp.setXYZ(i, sd.x + Math.sin(t) * 0.6, sd.y + Math.sin(t * 1.7) * 0.3, sd.z + Math.cos(t * 0.8) * 0.6);
      }
      fp.needsUpdate = true;
    }

    // 8. Resources InstancedMeshes
    let woodIdx = 0; let foodIdx = 0; let stoneIdx = 0; let oreIdx = 0;
    for (const r of sim.world.resources) {
      if (r.amount <= 4) continue;
      const scale = 0.58 + Math.min(0.62, (r.amount / r.maxAmount) * 0.62);
      const yaw = (r.x * 1.7 + r.z * 2.3) % (Math.PI * 2);

      if (r.type === 'wood' && woodIdx < 160) {
        this.tempObj.rotation.set(0, yaw, 0);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.position.set(r.x, r.y + 0.52 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.woodTrunk.setMatrixAt(woodIdx, this.tempObj.matrix);
        this.tempObj.position.set(r.x, r.y + 1.24 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.woodTier1.setMatrixAt(woodIdx, this.tempObj.matrix);
        this.tempObj.position.set(r.x, r.y + 1.86 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.woodTier2.setMatrixAt(woodIdx, this.tempObj.matrix);
        this.tempObj.position.set(r.x, r.y + 2.4 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.woodTier3.setMatrixAt(woodIdx, this.tempObj.matrix);
        this.tempObj.position.set(r.x, r.y + 0.04, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.woodShadow.setMatrixAt(woodIdx, this.tempObj.matrix);
        woodIdx += 1;
      } else if (r.type === 'food' && foodIdx < 160) {
        this.tempObj.rotation.set(0, yaw, 0);
        this.tempObj.scale.set(scale * 1.05, scale * 0.85, scale * 1.05);
        this.tempObj.position.set(r.x, r.y + 0.34 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.foodBush.setMatrixAt(foodIdx, this.tempObj.matrix);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.position.set(r.x + 0.28 * scale, r.y + 0.28 * scale, r.z - 0.16 * scale);
        this.tempObj.updateMatrix();
        this.resMeshes.foodBush2.setMatrixAt(foodIdx, this.tempObj.matrix);
        this.tempObj.position.set(r.x - 0.16 * scale, r.y + 0.56 * scale, r.z + 0.22 * scale);
        this.tempObj.updateMatrix();
        this.resMeshes.foodBerry.setMatrixAt(foodIdx, this.tempObj.matrix);
        foodIdx += 1;
      } else if (r.type === 'stone' && stoneIdx < 160) {
        this.tempObj.rotation.set(0.18, yaw, 0.1);
        this.tempObj.scale.set(scale * 1.15, scale * 0.72, scale * 0.95);
        this.tempObj.position.set(r.x, r.y + 0.28 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.stone.setMatrixAt(stoneIdx, this.tempObj.matrix);
        this.tempObj.scale.set(scale * 0.9, scale * 0.75, scale);
        this.tempObj.position.set(r.x + 0.42 * scale, r.y + 0.2 * scale, r.z + 0.26 * scale);
        this.tempObj.updateMatrix();
        this.resMeshes.stoneSub.setMatrixAt(stoneIdx, this.tempObj.matrix);
        stoneIdx += 1;
      } else if (r.type === 'ore' && oreIdx < 160) {
        this.tempObj.rotation.set(0.2, yaw, 0.35);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.position.set(r.x, r.y + 0.38 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.ore.setMatrixAt(oreIdx, this.tempObj.matrix);
        this.tempObj.position.set(r.x - 0.2 * scale, r.y + 0.55 * scale, r.z + 0.18 * scale);
        this.tempObj.updateMatrix();
        this.resMeshes.oreVein.setMatrixAt(oreIdx, this.tempObj.matrix);
        oreIdx += 1;
      }
    }
    this.resMeshes.woodTrunk.count = woodIdx;
    this.resMeshes.woodTier1.count = woodIdx;
    this.resMeshes.woodTier2.count = woodIdx;
    this.resMeshes.woodTier3.count = woodIdx;
    this.resMeshes.woodShadow.count = woodIdx;
    this.resMeshes.foodBush.count = foodIdx;
    this.resMeshes.foodBush2.count = foodIdx;
    this.resMeshes.foodBerry.count = foodIdx;
    this.resMeshes.stone.count = stoneIdx;
    this.resMeshes.stoneSub.count = stoneIdx;
    this.resMeshes.ore.count = oreIdx;
    this.resMeshes.oreVein.count = oreIdx;
    for (const key of Object.keys(this.resMeshes)) {
      this.resMeshes[key].instanceMatrix.needsUpdate = true;
    }

    // 9. Buildings & North Stone Bridge (always available in contemporary metropolis)
    if (!this.stoneBridgeMesh) {
      this.stoneBridgeMesh = createStoneBridge(getRiverCenterX(-12), -12, WATER_LEVEL, this.mats);
      this.scene.add(this.stoneBridgeMesh);
    }

    const aliveBIds = new Set();
    const litCandidates = [];
    const smokeEmitters = [];
    const litTypes = new Set([
      'apartment', 'parliament', 'university', 'hospital', 'exchange',
      'datacenter', 'media_hub', 'avenue', 'plaza', 'climate_lab',
      'fusion_plant', 'observatory', 'telemetry_tower',
      'campfire', 'house', 'road', 'library', 'power_station',
    ]);
    for (const b of sim.buildings) {
      aliveBIds.add(b.id);
      let g = this.buildingMeshes.get(b.id);
      if (!g) {
        g = this.createBuildingGroup(b);
        this.buildingMeshes.set(b.id, g);
        this.scene.add(g);
      }
      const progress = getBuildingProgress(b);
      const bp = g.getObjectByName('stage_blueprint');
      const sc = g.getObjectByName('stage_scaffolding');
      const dn = g.getObjectByName('stage_complete');
      if (bp) bp.visible = b.stage === 'blueprint';
      if (sc) {
        sc.visible = b.stage === 'scaffolding';
        sc.scale.y = Math.max(0.28, progress);
      }
      if (dn) dn.visible = b.stage === 'complete';

      if (b.stage === 'complete') {
        if (litTypes.has(b.type)) {
          litCandidates.push(b);
        }
        if (b.type === 'campfire') smokeEmitters.push({ x: b.x, y: b.y + 0.9, z: b.z });
        else if (b.type === 'house') smokeEmitters.push({ x: b.x + 0.68, y: b.y + 3.0, z: b.z - 0.35 });
        else if (b.type === 'workshop') smokeEmitters.push({ x: b.x + 0.95, y: b.y + 3.4, z: b.z - 0.65 });
        else if (b.type === 'power_station') smokeEmitters.push({ x: b.x - 1.05, y: b.y + 4.2, z: b.z - 0.55 });
        else if (b.type === 'datacenter') smokeEmitters.push({ x: b.x, y: b.y + 3.05, z: b.z - 0.35 });
        else if (b.type === 'fusion_plant') smokeEmitters.push({ x: b.x - 1.45, y: b.y + 3.7, z: b.z - 1.05 });
        else if (b.type === 'apartment') smokeEmitters.push({ x: b.x - 0.2, y: b.y + 4.75, z: b.z - 0.15 });
        else if (b.type === 'exchange') smokeEmitters.push({ x: b.x, y: b.y + 5.2, z: b.z - 0.1 });
        else if (b.type === 'hospital') smokeEmitters.push({ x: b.x + 0.9, y: b.y + 2.85, z: b.z - 0.4 });
      }
    }
    for (const [id, g] of this.buildingMeshes.entries()) {
      if (!aliveBIds.has(id)) {
        this.scene.remove(g);
        this.buildingMeshes.delete(id);
      }
    }

    // Smoke puffs rising from chimneys & campfires
    let smokeIdx = 0;
    for (let i = 0; i < this.smokeState.length; i += 1) {
      const p = this.smokeState[i];
      if (!sim.paused) p.age += dt * motionMult;
      if (p.age >= p.life && smokeEmitters.length > 0) {
        const em = smokeEmitters[i % smokeEmitters.length];
        p.active = true;
        p.x = em.x + (Math.random() - 0.5) * 0.25;
        p.y = em.y;
        p.z = em.z + (Math.random() - 0.5) * 0.25;
        p.age = 0;
        p.life = 2.8 + Math.random() * 1.8;
      }
      if (!p.active) continue;
      if (!sim.paused) {
        p.y += dt * 1.25 * motionMult;
        p.x += wx * dt * 0.55 * motionMult;
        p.z += wz * dt * 0.55 * motionMult;
      }
      const prog = Math.min(1, p.age / p.life);
      const sc = (0.45 + prog * 1.45) * (1 - prog * 0.35);
      this.tempObj.position.set(p.x, p.y, p.z);
      this.tempObj.rotation.set(prog, prog * 0.6, 0);
      this.tempObj.scale.setScalar(Math.max(0.01, sc));
      this.tempObj.updateMatrix();
      this.smokeMesh.setMatrixAt(smokeIdx, this.tempObj.matrix);
      smokeIdx += 1;
    }
    this.smokeMesh.count = smokeIdx;
    this.smokeMesh.instanceMatrix.needsUpdate = true;

    const lampStrength = Math.max(0, 1 - daylight * 1.1) * (isStorm ? 1.35 : 1.0);
    this.mats.windowWarm.emissiveIntensity = (0.08 + lampStrength * 1.45) * power;
    for (let i = 0; i < MAX_WARM_LIGHTS; i += 1) {
      const pl = this.warmLights[i];
      const b = litCandidates[i];
      if (b) {
        pl.position.set(b.x, b.y + (b.type === 'campfire' ? 1.2 : 2.3), b.z);
        pl.intensity = b.type === 'campfire' ? 4.2 + lampStrength * 6.5 : lampStrength * 8.0 * power;
      } else {
        pl.intensity = 0;
      }
    }

    // 10. Anomaly Monoliths
    const aliveMIds = new Set();
    for (const m of sim.world.monoliths) {
      aliveMIds.add(m.id);
      if (!this.monolithMeshes.has(m.id)) {
        const mg = createMonolithModel(m, this.mats, this.rotatingParts);
        this.monolithMeshes.set(m.id, mg);
        this.scene.add(mg);
      }
    }
    for (const [id, mg] of this.monolithMeshes.entries()) {
      if (!aliveMIds.has(id)) {
        this.scene.remove(mg);
        this.monolithMeshes.delete(id);
      }
    }

    // 11. Rotating parts
    for (const item of this.rotatingParts) {
      if (!sim.paused) {
        item.obj.rotation[item.axis] += item.speed * dt * sim.speed * 0.5 * motionMult;
      }
    }

    // 12. Wildlife InstancedMeshes
    const wl = sim.world.wildlife;
    let bIdx = 0;
    if (wl?.birds) {
      for (let i = 0; i < wl.birds.length && bIdx < MAX_BIRDS; i += 1) {
        const bd = wl.birds[i];
        const yaw = Math.atan2(bd.vx, bd.vz);
        const flap = Math.sin(bd.wingPhase) * 0.58;
        this.tempObj.position.set(bd.x, bd.y, bd.z);
        this.tempObj.rotation.set(0, yaw, 0);
        this.tempObj.scale.setScalar(1);
        this.tempObj.updateMatrix();
        this.birdBodies.setMatrixAt(bIdx, this.tempObj.matrix);

        this.tempObj.rotation.set(0, yaw, flap);
        this.tempObj.updateMatrix();
        this.birdWingR.setMatrixAt(bIdx, this.tempObj.matrix);

        this.tempObj.rotation.set(0, yaw + Math.PI, -flap);
        this.tempObj.updateMatrix();
        this.birdWingL.setMatrixAt(bIdx, this.tempObj.matrix);
        bIdx += 1;
      }
    }
    this.birdBodies.count = bIdx;
    this.birdWingL.count = bIdx;
    this.birdWingR.count = bIdx;
    this.birdBodies.instanceMatrix.needsUpdate = true;
    this.birdWingL.instanceMatrix.needsUpdate = true;
    this.birdWingR.instanceMatrix.needsUpdate = true;

    let dIdx = 0;
    if (wl?.deer) {
      for (let i = 0; i < wl.deer.length && dIdx < MAX_DEER; i += 1) {
        const dr = wl.deer[i];
        const isMoving = Math.hypot(dr.vx, dr.vz) > 0.2;
        const bob = isMoving ? Math.abs(Math.sin(this.renderTime * 7 + i)) * 0.06 : 0;
        this.tempObj.position.set(dr.x, dr.y + bob, dr.z);
        this.tempObj.rotation.set(0, dr.heading, 0);
        this.tempObj.scale.setScalar(1);
        this.tempObj.updateMatrix();
        this.deerBodies.setMatrixAt(dIdx, this.tempObj.matrix);
        this.deerHeads.setMatrixAt(dIdx, this.tempObj.matrix);
        dIdx += 1;
      }
    }
    this.deerBodies.count = dIdx;
    this.deerHeads.count = dIdx;
    this.deerBodies.instanceMatrix.needsUpdate = true;
    this.deerHeads.instanceMatrix.needsUpdate = true;

    // 13. Articulated Citizens InstancedMesh
    this.citizenIndexMap.length = 0;
    let cIdx = 0;
    const activeSpeech = [];
    let speakerPos = null;
    const speakerId = sim.culture?.speakerId;

    for (const source of sim.citizens) {
      const c = this.displayPose(source);
      if (!c.alive || cIdx >= MAX_CITIZENS) continue;
      this.citizenIndexMap.push(c.id);

      const isMoving = Math.hypot(c.vx, c.vz) > 0.2;
      const bob = isMoving ? Math.abs(Math.cos(c.walkPhase)) * 0.026 : 0;
      const ageScale = c.age < 14 ? 0.72 : 1.0;

      this.tempObj.position.set(c.x, c.y + bob, c.z);
      this.tempObj.rotation.set(0, c.heading, 0);
      this.tempObj.scale.setScalar(ageScale);
      this.tempObj.updateMatrix();

      this.citizenBodies.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenMantles.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenHeads.setMatrixAt(cIdx, this.tempObj.matrix);

      const identity = Number(c.id.split('_').pop()) || cIdx;
      this.citizenHeads.setColorAt(cIdx,this.tempColor.setHex([0x975838,0xdfa882,0xc08660,0xf2c5a1,0x71442d][identity % 5]));
      this.hair.setMatrixAt(cIdx,this.tempObj.matrix);
      this.hair.setColorAt(cIdx,this.tempColor.setHex(c.age > 64 ? 0xbfb8ab : [0x271e18,0x533527,0xa27140,0x181615][identity % 4]));
      // Faction crest scales slightly up in epistemic lens
      const pipScale = this.lensMode === 'epistemic'
        ? ageScale * (0.9 + (c.epistemic.simulationSuspicion / 100) * 1.45)
        : ageScale;
      this.tempObj.scale.setScalar(pipScale);
      this.tempObj.updateMatrix();
      this.citizenPips.setMatrixAt(cIdx, this.tempObj.matrix);

      // Articulated swinging/gesturing arms
      const sinH = Math.sin(c.heading);
      const cosH = Math.cos(c.heading);
      const isGesturing = [
        'debate_plaza', 'build', 'run_experiment',
        'protest_plaza', 'draft_bill', 'statistical_audit', 'work_research',
        'raise_inquiry', 'solve_inquiry', 'self_learn',
      ].includes(c.currentAction);
      const swingL = isMoving ? Math.sin(c.walkPhase) * 0.58 : isGesturing ? -0.95 + Math.sin(this.renderTime * 5 + cIdx) * 0.28 : 0.08;
      const swingR = isMoving ? -Math.sin(c.walkPhase) * 0.58 : isGesturing ? -1.1 - Math.sin(this.renderTime * 5 + cIdx) * 0.28 : 0.08;
      for (let k=0;k<2;k++) {
        const side = k === 0 ? 1 : -1;
        const stride = isMoving ? -Math.sin(c.walkPhase)*0.46*side : 0;
        this.tempObj.position.set(c.x + side*cosH*0.079*ageScale, c.y + (0.41+bob)*ageScale,
          c.z - side*sinH*0.079*ageScale);
        this.tempObj.rotation.set(stride,c.heading,side*0.025,'YXZ');
        this.tempObj.scale.setScalar(ageScale);
        this.tempObj.updateMatrix();
        this.legs.setMatrixAt(cIdx*2+k,this.tempObj.matrix);
      }
      const armOffset = 0.19 * ageScale;
      const armY = c.y + bob + 0.68 * ageScale;

      this.tempObj.scale.setScalar(ageScale);
      this.tempObj.position.set(c.x + cosH * armOffset, armY, c.z - sinH * armOffset);
      this.tempObj.rotation.set(swingL, c.heading, 0.14);
      this.tempObj.updateMatrix();
      this.citizenLeftArms.setMatrixAt(cIdx, this.tempObj.matrix);

      this.tempObj.position.set(c.x - cosH * armOffset, armY, c.z + sinH * armOffset);
      this.tempObj.rotation.set(swingR, c.heading, -0.14);
      this.tempObj.updateMatrix();
      this.citizenRightArms.setMatrixAt(cIdx, this.tempObj.matrix);

      this.tempObj.rotation.order = 'XYZ';
      // Carried cargo crate
      if (c.carriedItem) {
        this.tempObj.position.set(c.x + sinH * 0.26 * ageScale, c.y + bob + 0.48 * ageScale, c.z + cosH * 0.26 * ageScale);
        this.tempObj.rotation.set(0, c.heading, 0);
        this.tempObj.scale.setScalar(ageScale);
        this.tempObj.updateMatrix();
        this.citizenCargo.setMatrixAt(cIdx, this.tempObj.matrix);
        const cargoHex = c.carriedItem === 'wood' ? WORLD_PALETTE.cargoWood
          : c.carriedItem === 'food' ? WORLD_PALETTE.cargoFood
            : c.carriedItem === 'ore' ? WORLD_PALETTE.cargoOre
              : WORLD_PALETTE.cargoStone;
        this.citizenCargo.setColorAt(cIdx, this.tempColor.setHex(cargoHex));
      } else {
        this.tempObj.scale.setScalar(0.0001);
        this.tempObj.position.set(0, -10, 0);
        this.tempObj.updateMatrix();
        this.citizenCargo.setMatrixAt(cIdx, this.tempObj.matrix);
      }

      // Ground contact shadow
      this.tempObj.scale.setScalar(ageScale);
      this.tempObj.position.set(c.x, c.y + 0.01, c.z);
      this.tempObj.rotation.set(0, 0, 0);
      this.tempObj.updateMatrix();
      this.citizenShadows.setMatrixAt(cIdx, this.tempObj.matrix);

      let tunicHex = WORLD_PALETTE.citizenTunics[c.vocation] || WORLD_PALETTE.citizenTunics.ai_researcher;
      let mantleHex = WORLD_PALETTE.citizenMantles[c.vocation] || WORLD_PALETTE.citizenMantles.ai_researcher;
      let pipHex = WORLD_PALETTE.factionMarkers[c.epistemic.faction] || WORLD_PALETTE.factionMarkers.none;
      if (this.lensMode === 'wealth') {
        const w = c.wealth ?? 40;
        const wHex = w < 25 ? WORLD_PALETTE.wealthLow
          : w < 75 ? WORLD_PALETTE.wealthMid
            : w < 140 ? WORLD_PALETTE.wealthHigh
              : WORLD_PALETTE.wealthElite;
        tunicHex = wHex;
        pipHex = wHex;
      }
      this.citizenBodies.setColorAt(cIdx, this.tempColor.setHex(tunicHex));
      this.citizenMantles.setColorAt(cIdx, this.tempColor.setHex(mantleHex));
      this.citizenLeftArms.setColorAt(cIdx, this.tempColor.setHex(mantleHex));
      this.citizenRightArms.setColorAt(cIdx, this.tempColor.setHex(mantleHex));
      this.citizenPips.setColorAt(cIdx, this.tempColor.setHex(pipHex));

      if (c.id === speakerId) {
        speakerPos = { x: c.x, y: c.y + 1.52, z: c.z };
      }

      if (c.speech && activeSpeech.length < MAX_SPEECH_MARKERS) {
        activeSpeech.push(c);
      }
      cIdx += 1;
    }

    this.hair.count = cIdx;
    this.legs.count = cIdx * 2;
    this.citizenBodies.count = cIdx;
    this.citizenMantles.count = cIdx;
    this.citizenHeads.count = cIdx;
    this.citizenLeftArms.count = cIdx;
    this.citizenRightArms.count = cIdx;
    this.citizenCargo.count = cIdx;
    this.citizenPips.count = cIdx;
    this.citizenShadows.count = cIdx;
    for (const m of [
      this.citizenBodies, this.hair, this.legs,
      this.citizenMantles,
      this.citizenHeads,
      this.citizenLeftArms,
      this.citizenRightArms,
      this.citizenCargo,
      this.citizenPips,
      this.citizenShadows,
    ]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    if (speakerPos && this.lensMode === 'social') {
      this.speakerHalo.visible = true;
      this.speakerHalo.position.set(speakerPos.x, speakerPos.y, speakerPos.z);
    } else {
      this.speakerHalo.visible = false;
    }

    // Emergent civic gathering plaza beacon
    if (this.eventBeacon) {
      const activeEv = sim.culture?.activeEvent;
      const plaza = activeEv && sim.tick < activeEv.expiresTick
        ? sim.buildings.find((b) => b.stage === 'complete' && b.type === 'plaza')
        : null;
      if (activeEv && plaza) {
        const beaconHex = activeEv.id === 'science_symposium' ? WORLD_PALETTE.brass
          : activeEv.id === 'arts_festival' ? WORLD_PALETTE.terracotta
            : activeEv.id === 'energy_summit' ? WORLD_PALETTE.climateGreen
              : WORLD_PALETTE.plasterWarm;
        this.eventBeacon.visible = true;
        this.eventBeacon.position.set(plaza.x, plaza.y + 0.06, plaza.z);
        this.eventBeaconRingMat.color.setHex(beaconHex);
        this.eventBeaconLanternMat.color.setHex(beaconHex);
        this.eventBeaconLanternMat.emissive.setHex(beaconHex);
        this.eventBeaconLanternMat.emissiveIntensity = 0.35 + Math.sin(this.renderTime * 2.1) * 0.18;
      } else {
        this.eventBeacon.visible = false;
      }
    }

    // 14. 3D Analytical Overlay Lenses
    this.updateOverlayLens(sim);

    // 15. Selection reticle & Follow Cam
    let reticlePos = null;
    if (this.selectedEntity) {
      if (this.selectedEntity.kind === 'citizen') {
        const sc = sim.citizens.find((item) => item.id === this.selectedEntity.id && item.alive);
        if (sc) reticlePos = { x: sc.x, y: sc.y + 0.08, z: sc.z, scale: 1.0 };
      } else if (this.selectedEntity.kind === 'building') {
        const sb = sim.buildings.find((item) => item.id === this.selectedEntity.id);
        if (sb) reticlePos = { x: sb.x, y: sb.y + 0.16, z: sb.z, scale: sb.radius * 1.48 };
      } else if (this.selectedEntity.kind === 'monolith') {
        const sm = sim.world.monoliths.find((item) => item.id === this.selectedEntity.id);
        if (sm) reticlePos = { x: sm.x, y: sm.y + 0.14, z: sm.z, scale: 1.9 };
      }
    }
    if (reticlePos) {
      this.reticle.visible = true;
      this.reticle.position.set(reticlePos.x, reticlePos.y, reticlePos.z);
      this.reticle.scale.setScalar(reticlePos.scale);
    } else {
      this.reticle.visible = false;
    }

    if (this.followTransit) {
      const delta = this.tempVec.copy(this.district.train.position);
      delta.y += 0.4;
      delta.sub(this.controls.target).multiplyScalar(1 - Math.exp(-dt * 6));
      this.controls.target.add(delta);
      this.camera.position.add(delta);
    } else if (this.followCitizenId) {
      const targetC = sim.citizens.find((item) => item.id === this.followCitizenId && item.alive);
      if (targetC) {
        const pose = this.displayPose(targetC);
        const desired = this.tempVec.set(pose.x, pose.y + 0.85, pose.z);
        const delta = desired.clone().sub(this.controls.target).multiplyScalar(Math.min(1, dt * 4.5));
        this.controls.target.add(delta);
        this.camera.position.add(delta);
      } else {
        this.followCitizenId = null;
      }
    }

    // 16. Projected speech markers
    const rect = this.canvas.getBoundingClientRect();
    const placed = [];
    for (let i = 0; i < MAX_SPEECH_MARKERS; i += 1) {
      const el = this.speechEls[i];
      const c = activeSpeech[i];
      if (!c || rect.width === 0) {
        el.style.display = 'none';
        continue;
      }
      this.tempVec.set(c.x, c.y + 1.95, c.z).project(this.camera);
      if (this.tempVec.z > 1 || this.tempVec.x < -0.92 || this.tempVec.x > 0.92 || this.tempVec.y < -0.92 || this.tempVec.y > 0.92) {
        el.style.display = 'none';
        continue;
      }
      const sx = Math.round((this.tempVec.x * 0.5 + 0.5) * rect.width);
      const sy = Math.round((-this.tempVec.y * 0.5 + 0.5) * rect.height);
      const overlaps = placed.some((p) => Math.abs(p.x - sx) < 168 && Math.abs(p.y - sy) < 24);
      if (overlaps) {
        el.style.display = 'none';
        continue;
      }
      placed.push({ x: sx, y: sy });
      el.style.display = 'block';
      el.style.left = `${sx}px`;
      el.style.top = `${sy}px`;
      el.dataset.kind = c.speech.kind || 'social';
      el.dataset.custom = c.speech.custom ? 'true' : 'false';
      const bodyTxt = spokenText(c.speech);
      const speaker = c.givenName || '';
      const txt = speaker && !bodyTxt.startsWith(speaker) ? `${speaker}: ${bodyTxt}` : bodyTxt;
      el.textContent = txt.length > 74 ? `${txt.slice(0, 71)}...` : txt;
    }
  }

  updateOverlayLens(sim) {
    if (this.lensMode === 'world' || this.lensMode === 'ecology') {
      this.overlayLines.visible = false;
      return;
    }
    this.overlayLines.visible = true;
    const posArr = this.overlayLines.geometry.attributes.position.array;
    const colArr = this.overlayLines.geometry.attributes.color.array;
    let segCount = 0;

    const addSeg = (x1, y1, z1, x2, y2, z2, hex) => {
      if (segCount >= MAX_OVERLAY_SEGS) return;
      const base = segCount * 6;
      posArr[base] = x1; posArr[base + 1] = y1; posArr[base + 2] = z1;
      posArr[base + 3] = x2; posArr[base + 4] = y2; posArr[base + 5] = z2;
      this.tempColor.setHex(hex);
      colArr[base] = this.tempColor.r; colArr[base + 1] = this.tempColor.g; colArr[base + 2] = this.tempColor.b;
      colArr[base + 3] = this.tempColor.r; colArr[base + 4] = this.tempColor.g; colArr[base + 5] = this.tempColor.b;
      segCount += 1;
    };

    const living = sim.citizens.filter((c) => c.alive);
    const livingMap = new Map(living.map((c) => [c.id, c]));

    if (this.lensMode === 'social') {
      const seen = new Set();
      const plaza = sim.buildings.find((b) => b.type === 'plaza' || b.type === 'parliament');
      for (const c of living) {
        if (plaza && (c.currentAction === 'protest_plaza' || c.currentAction === 'draft_bill')) {
          addSeg(c.x, c.y + 1.15, c.z, plaza.x, plaza.y + 2.1, plaza.z, c.currentAction === 'protest_plaza' ? WORLD_PALETTE.linkRival : WORLD_PALETTE.linkAlly);
        }
        for (const r of Object.values(c.relationships || {})) {
          if (r.kind !== 'ally' && r.kind !== 'kin' && r.kind !== 'mentor' && r.kind !== 'rival') continue;
          const o = livingMap.get(r.targetId);
          if (!o) continue;
          const pairKey = c.id < o.id ? `${c.id}_${o.id}` : `${o.id}_${c.id}`;
          if (seen.has(pairKey)) continue;
          seen.add(pairKey);
          const hex = r.kind === 'rival'
            ? WORLD_PALETTE.linkRival
            : r.kind === 'kin'
              ? WORLD_PALETTE.linkKin
              : WORLD_PALETTE.linkAlly;
          addSeg(c.x, c.y + 0.9, c.z, o.x, o.y + 0.9, o.z, hex);
        }
      }
    } else if (this.lensMode === 'epistemic') {
      const mono = sim.world.monoliths[0];
      const activeExps = getActiveExperiments(sim);
      const expTarget = activeExps[0] ? getExperimentTargetCoords(sim, activeExps[0]) : null;
      const obs = sim.buildings.find((b) => b.stage === 'complete' && (b.type === 'observatory' || b.type === 'telemetry_tower'));
      const dc = sim.buildings.find((b) => b.stage === 'complete' && (b.type === 'datacenter' || b.type === 'university'));
      const plaza = sim.buildings.find((b) => b.stage === 'complete' && b.type === 'plaza');

      for (const c of living) {
        if ((c.currentAction === 'raise_inquiry' || c.currentAction === 'solve_inquiry') && (dc || plaza)) {
          const tgt = dc || plaza;
          addSeg(c.x, c.y + 1.25, c.z, tgt.x, tgt.y + 2.3, tgt.z, WORLD_PALETTE.linkAlly);
        } else if (c.currentAction === 'statistical_audit' && dc) {
          addSeg(c.x, c.y + 1.25, c.z, dc.x, dc.y + 2.6, dc.z, WORLD_PALETTE.beamEpistemic);
        } else if (c.epistemic.simulationSuspicion >= 20 || c.epistemic.anomalyCount > 0) {
          if (mono) addSeg(c.x, c.y + 1.25, c.z, mono.x, mono.y + 3.2, mono.z, WORLD_PALETTE.linkRival);
          else if (expTarget) addSeg(c.x, c.y + 1.25, c.z, expTarget.x, 2.2, expTarget.z, WORLD_PALETTE.beamEpistemic);
          else if (obs) addSeg(c.x, c.y + 1.25, c.z, obs.x, obs.y + 2.8, obs.z, WORLD_PALETTE.beamEpistemic);
          else if (dc) addSeg(c.x, c.y + 1.25, c.z, dc.x, dc.y + 2.4, dc.z, WORLD_PALETTE.beamEpistemic);
        }
      }
    } else if (this.lensMode === 'wealth') {
      const hub = sim.buildings.find((b) => b.stage === 'complete' && b.type === 'exchange')
        || sim.buildings.find((b) => b.stage === 'complete' && b.type === 'parliament');
      if (hub) {
        for (const c of living) {
          if (c.startupName || (c.wealth ?? 40) >= 100) {
            addSeg(c.x, c.y + 1.15, c.z, hub.x, hub.y + 2.4, hub.z, WORLD_PALETTE.brass);
          }
        }
      }
    }

    this.overlayLines.geometry.setDrawRange(0, segCount * 2);
    this.overlayLines.geometry.attributes.position.needsUpdate = true;
    this.overlayLines.geometry.attributes.color.needsUpdate = true;
  }

  setTheme(theme) {
    this.theme = theme === 'paper' ? 'paper' : 'dark';
  }

  setLensMode(mode) {
    const allowed = ['world', 'social', 'epistemic', 'ecology', 'wealth'];
    this.lensMode = allowed.includes(mode) ? mode : 'world';
    this.footpathTimer = 10; // Force immediate redraw of footpath/fertility overlay
  }

  setSelectedEntity(entity) {
    this.selectedEntity = entity;
  }

  toggleTransit() {
    this.followTransit = !this.followTransit;
    this.followCitizenId = null;
  }

  setFollowCitizen(citizenId) {
    this.followTransit = false;
    this.followCitizenId = citizenId || null;
  }

  resetCamera() {
    this.followTransit = false;
    this.followCitizenId = null;
    this.camera.position.set(25, 22, 27);
    this.controls.target.set(5, 0.85, 2.5);
    this.controls.update();
  }

  updateSize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    if (this.camera) {
      this.camera.aspect = h > 0 ? w / h : 16 / 9;
      this.camera.updateProjectionMatrix();
    }
  }

  handlePointerDown = (e) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  };

  handlePointerUp = (e) => {
    const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (this.atlasFrame || moveDist > 6) return;
    this.pickAtClientPos(e.clientX, e.clientY);
  };

  pickAtClientPos(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const citHits = this.raycaster.intersectObject(this.citizenBodies, false);
    if (citHits.length > 0 && citHits[0].instanceId !== undefined) {
      const id = this.citizenIndexMap[citHits[0].instanceId];
      if (id) {
        const entity = { kind: 'citizen', id };
        this.selectedEntity = entity;
        if (this.onSelectEntity) this.onSelectEntity(entity);
        return entity;
      }
    }

    if (this.raycaster.intersectObject(this.district.train, true).length) {
      this.toggleTransit();
      return null;
    }

    const monoTargets = Array.from(this.monolithMeshes.values());
    if (monoTargets.length > 0) {
      const monoHits = this.raycaster.intersectObjects(monoTargets, true);
      if (monoHits.length > 0) {
        let obj = monoHits[0].object;
        while (obj && !obj.userData?.kind) obj = obj.parent;
        if (obj?.userData?.id) {
          const entity = { kind: 'monolith', id: obj.userData.id };
          this.selectedEntity = entity;
          if (this.onSelectEntity) this.onSelectEntity(entity);
          return entity;
        }
      }
    }

    const bTargets = Array.from(this.buildingMeshes.values());
    if (bTargets.length > 0) {
      const bHits = this.raycaster.intersectObjects(bTargets, true);
      if (bHits.length > 0) {
        let obj = bHits[0].object;
        while (obj && !obj.userData?.kind) obj = obj.parent;
        if (obj?.userData?.id) {
          const entity = { kind: 'building', id: obj.userData.id };
          this.selectedEntity = entity;
          if (this.onSelectEntity) this.onSelectEntity(entity);
          return entity;
        }
      }
    }

    return null;
  }

  getCitizenScreenPos(index) {
    const id = this.citizenIndexMap[index];
    if (!id) return null;
    const c = this.sim.citizens.find((item) => item.id === id && item.alive);
    if (!c) return null;
    const rect = this.canvas.getBoundingClientRect();
    const pose = this.displayPose(c);
    const v = new THREE.Vector3(pose.x, pose.y + 0.62, pose.z).project(this.camera);
    if (v.z > 1) return null;
    return {
      id: c.id,
      name: c.name,
      x: Math.round(rect.left + (v.x * 0.5 + 0.5) * rect.width),
      y: Math.round(rect.top + (-v.y * 0.5 + 0.5) * rect.height),
    };
  }

  bindEvents() {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    this.canvas.addEventListener('pointerup', this.handlePointerUp);

    this.resizeObserver = new ResizeObserver(() => this.updateSize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }

    this.onVisibility = () => {
      this.hidden = document.hidden;
      this.lastFrameMs = performance.now();
    };
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  startLoop() {
    const frame = (nowMs) => {
      this.rafId = requestAnimationFrame(frame);
      if (this.hidden || this.studying || this.sim.replaying) { this.lastFrameMs = nowMs; return; }

      const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      if (!this.sim.paused) {
        if (this.sim.limitTick) {
          this.simAccumulator = Math.max(0, this.sim.limitTick() - this.sim.tick) * 0.25;
        } else this.simAccumulator += dt * this.sim.speed;
        let steps = 0;
        while (this.simAccumulator >= 0.25 && steps < 12) {
          if (!this.atlasFrame && this.sim.speed <= 5 && !this.reducedMotion) {
            for (const c of this.sim.citizens) {
              if (!this.poses.has(c)) this.poses.set(c,{view:Object.create(c)});
              const pose = this.poses.get(c);
              pose.x = c.x; pose.z = c.z; pose.y = c.y; pose.walkPhase = c.walkPhase;
            }
          }
          this.sim.step();
          this.simAccumulator -= 0.25;
          steps += 1;
        }
        if (steps > 0 && this.onSimStepped) {
          this.onSimStepped();
        }
      }

      if (this.atlasFrame) {
        this.atlasFrame(dt);
        return;
      }
      this.controls.update();
      this.syncWorldVisuals(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  dispose() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.resizeObserver) this.resizeObserver.disconnect();
    this.district?.dispose();
    this.facadeFinish.dispose();
    this.controls.dispose();
    if (this.envRT) this.envRT.dispose();
    this.renderer.dispose();
  }
}

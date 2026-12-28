import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  WORLD_HALF,
  WORLD_SIZE,
  WATER_LEVEL,
  getElevation,
  getRiverCenterX,
  isInRiver,
} from '../sim/world.js';
import { getBuildingProgress } from '../sim/buildings.js';
import { WORLD_PALETTE } from './palette.js';
import { createTextureBundle } from './textures.js';
import {
  createMaterialLibrary,
  buildCompleteBuilding,
  createMonolithModel,
  createRiverBridge,
} from './models.js';
import { translateRichEntry } from '../i18n/index.js';

const MAX_CITIZENS = 64;
const MAX_WARM_LIGHTS = 6;
const MAX_SPEECH_MARKERS = 4;

export class AgoraScene {
  constructor({ canvas, speechLayer, sim, onSelectEntity }) {
    this.canvas = canvas;
    this.speechLayer = speechLayer;
    this.sim = sim;
    this.onSelectEntity = onSelectEntity;

    this.theme = 'dark';
    this.followCitizenId = null;
    this.selectedEntity = null;
    this.hidden = false;
    this.rafId = null;
    this.lastFrameMs = performance.now();
    this.simAccumulator = 0;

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

    this.initRenderer();
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 4);
    this.textures = createTextureBundle(maxAniso);
    this.mats = createMaterialLibrary(this.textures);

    this.initScene();
    this.buildTerrain();
    this.buildWorldBoundary();
    this.buildResourceMeshes();
    this.buildCitizenMeshes();
    this.buildRainSystem();
    this.buildSelectionReticle();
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
    this.renderer.toneMappingExposure = 1.08;
    this.updateSize();
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WORLD_PALETTE.bgDark);
    this.scene.fog = new THREE.FogExp2(WORLD_PALETTE.bgDark, 0.0085);

    const rect = this.canvas.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9;
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.5, 240);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.18;
    this.controls.minDistance = 7;
    this.controls.maxDistance = 88;
    this.controls.panSpeed = 0.85;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.hemiLight = new THREE.HemisphereLight(
      WORLD_PALETTE.hemiSkyDay,
      WORLD_PALETTE.hemiGroundDay,
      0.9
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(WORLD_PALETTE.sunDay, 1.65);
    this.sunLight.position.set(30, 38, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 6;
    this.sunLight.shadow.camera.far = 135;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);

    // Subtle warm architectural rim light for sculptural separation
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

  buildTerrain() {
    const segs = 160;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const cGrass = new THREE.Color(WORLD_PALETTE.terrainGrass);
    const cMeadow = new THREE.Color(WORLD_PALETTE.terrainMeadow);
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

      // Smooth biome blending (no blocky transitions)
      c.copy(cGrass);
      if (y > 1.0) {
        c.lerp(cMeadow, Math.min(1, (y - 1.0) * 1.4));
      }
      if (y > 1.45) {
        c.lerp(cOchre, Math.min(1, (y - 1.45) * 1.5));
      }
      if (y > 2.15) {
        c.lerp(cRock, Math.min(1, (y - 2.15) * 1.6));
      }
      if (riverDist < 7.2) {
        c.lerp(cFertile, Math.max(0, 1 - (riverDist - 3.2) / 4.0) * 0.85);
      }
      if (riverDist < 3.5) {
        c.lerp(cBank, Math.max(0, 1 - (riverDist - 1.8) / 1.7) * 0.92);
      }
      if (edgeDist < 2.8) {
        c.lerp(cEdge, Math.max(0, 1 - edgeDist / 2.8) * 0.88);
      }

      // Subtle architectural topographic contour rings every 0.55 units
      if (y > 0.35 && edgeDist > 1.8) {
        const mod = Math.abs(((y / 0.55) % 1) - 0.5);
        if (mod > 0.468) {
          c.lerp(cContour, 0.24);
        }
      }

      // Subtle altitude shading
      const shade = 0.92 + Math.min(0.14, Math.max(-0.1, (y - 0.5) * 0.065));
      colors[i * 3] = Math.min(1, c.r * shade);
      colors[i * 3 + 1] = Math.min(1, c.g * shade);
      colors[i * 3 + 2] = Math.min(1, c.b * shade);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: this.textures.terrain,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: false,
    });
    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    // Tiered dark architectural exhibition plinth underneath terrain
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

    // Animated sunlit mineral river water plane
    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE - 0.3, WORLD_SIZE - 0.3, 1, 1);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.water,
      bumpMap: this.textures.waterBump,
      bumpScale: 0.055,
      roughness: 0.22,
      metalness: 0.14,
      transparent: true,
      opacity: 0.9,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = WATER_LEVEL;
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // Arched timber-and-stone footbridge spanning the river near the village
    const bridgeZ = 2;
    const bridgeX = getRiverCenterX(bridgeZ);
    const bridge = createRiverBridge(bridgeX, bridgeZ, WATER_LEVEL, this.mats);
    this.scene.add(bridge);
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

      // Architectural pilasters every 12 units
      for (let off = -30; off <= 30; off += 12) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(s.alongX ? 0.55 : 0.96, h + 0.28, s.alongX ? 0.96 : 0.55), capMat);
        pil.position.set(s.alongX ? off : s.x, h * 0.5, s.alongX ? s.z : off);
        pil.castShadow = true;
        pil.receiveShadow = true;
        group.add(pil);
      }
    }

    // Four tall corner survey monuments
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

  buildResourceMeshes() {
    const cap = 160;
    const matTrunk = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.trunk, map: this.textures.timber, roughness: 0.9 });
    const matLeaf1 = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliageDark, roughness: 0.86 });
    const matLeaf2 = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliageMid, roughness: 0.84 });
    const matLeaf3 = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliageLight, roughness: 0.82 });
    const matFood = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foodBush, roughness: 0.85 });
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
      woodTrunk: new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.19, 1.05, 10), matTrunk, cap),
      woodTier1: new THREE.InstancedMesh(new THREE.ConeGeometry(0.84, 1.25, 10), matLeaf1, cap),
      woodTier2: new THREE.InstancedMesh(new THREE.ConeGeometry(0.64, 1.12, 10), matLeaf2, cap),
      woodTier3: new THREE.InstancedMesh(new THREE.ConeGeometry(0.42, 0.92, 10), matLeaf3, cap),
      woodShadow: new THREE.InstancedMesh(shadowPlane, matShadow, cap),
      foodBush: new THREE.InstancedMesh(new THREE.SphereGeometry(0.48, 10, 8), matFood, cap),
      foodBush2: new THREE.InstancedMesh(new THREE.SphereGeometry(0.34, 10, 8), matLeaf2, cap),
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
    // Sculpted draped architectural figurine silhouette via LatheGeometry (16 smooth radial segments)
    const profile = [
      new THREE.Vector2(0.25, 0.0),
      new THREE.Vector2(0.26, 0.14),
      new THREE.Vector2(0.21, 0.42),
      new THREE.Vector2(0.18, 0.68),
      new THREE.Vector2(0.22, 0.78),
      new THREE.Vector2(0.12, 0.84),
      new THREE.Vector2(0.0, 0.85),
    ];
    const bodyGeo = new THREE.LatheGeometry(profile, 16);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.08 });
    this.citizenBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_CITIZENS);
    this.citizenBodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenBodies.castShadow = true;
    this.citizenBodies.receiveShadow = true;
    this.citizenBodies.frustumCulled = false;
    this.scene.add(this.citizenBodies);

    // Mantle collar for clear silhouette hierarchy
    const mantleGeo = new THREE.CylinderGeometry(0.14, 0.25, 0.18, 14);
    mantleGeo.translate(0, 0.74, 0);
    const mantleMat = new THREE.MeshStandardMaterial({ roughness: 0.78, metalness: 0.06 });
    this.citizenMantles = new THREE.InstancedMesh(mantleGeo, mantleMat, MAX_CITIZENS);
    this.citizenMantles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenMantles.castShadow = true;
    this.citizenMantles.frustumCulled = false;
    this.scene.add(this.citizenMantles);

    // Smooth sculpted head
    const headGeo = new THREE.SphereGeometry(0.14, 14, 12);
    headGeo.translate(0, 0.99, 0);
    const headMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.citizenSkin, roughness: 0.62 });
    this.citizenHeads = new THREE.InstancedMesh(headGeo, headMat, MAX_CITIZENS);
    this.citizenHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenHeads.castShadow = true;
    this.citizenHeads.frustumCulled = false;
    this.scene.add(this.citizenHeads);

    // Crisp faction crest diamond above head
    const pipGeo = new THREE.OctahedronGeometry(0.085, 0);
    pipGeo.translate(0, 1.28, 0);
    const pipMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.5 });
    this.citizenPips = new THREE.InstancedMesh(pipGeo, pipMat, MAX_CITIZENS);
    this.citizenPips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenPips.frustumCulled = false;
    this.scene.add(this.citizenPips);

    // Grounded soft contact shadow disc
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

    this.citizenIndexMap = [];
  }

  buildRainSystem() {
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
    const mat = new THREE.LineBasicMaterial({
      color: 0xc2b9a8,
      transparent: true,
      opacity: 0.36,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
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

  createBuildingGroup(b) {
    const group = new THREE.Group();
    group.userData = { kind: 'building', id: b.id, type: b.type };

    // Architectural masonry foundation pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(b.radius * 1.48, 0.2, b.radius * 1.48),
      this.mats.stoneDark
    );
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    group.add(pad);

    // Stage 1: Blueprint corner stakes & perimeter cord
    const stakeGroup = new THREE.Group();
    stakeGroup.name = 'stage_blueprint';
    const stakeMat = this.mats.brass;
    const stakeGeo = new THREE.CylinderGeometry(0.05, 0.06, 0.72, 8);
    const off = b.radius * 0.68;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const s = new THREE.Mesh(stakeGeo, stakeMat);
        s.position.set(sx * off, 0.36, sz * off);
        s.castShadow = true;
        stakeGroup.add(s);
      }
    }
    group.add(stakeGroup);

    // Stage 2: Timber scaffolding frame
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

    // Stage 3: Complete bespoke building model
    const doneGroup = new THREE.Group();
    doneGroup.name = 'stage_complete';
    buildCompleteBuilding(doneGroup, b, this.mats, this.rotatingParts);
    group.add(doneGroup);

    group.position.set(b.x, b.y, b.z);
    return group;
  }

  syncWorldVisuals(dt) {
    const sim = this.sim;

    // 1. Animate river surface gently
    if (!sim.paused && this.textures.waterBump) {
      this.textures.waterBump.offset.y += dt * 0.06 * Math.min(3, sim.speed);
      this.textures.waterBump.offset.x += dt * 0.015;
    }

    // 2. Solar lighting & atmospheric depth
    const angle = sim.world.dayProgress * Math.PI * 2;
    const sunY = Math.sin(angle);
    const daylight = Math.max(0, Math.min(1, (sunY + 0.18) / 0.85));
    const dusk = Math.max(0, 1 - Math.abs(sunY) * 3.2);

    this.sunLight.position.set(Math.cos(angle) * 46, Math.max(11, sunY * 44 + 14), 24);
    const isStorm = sim.world.weather === 'storm';
    const isRain = sim.world.weather === 'rain';
    const weatherDim = isStorm ? 0.56 : isRain ? 0.76 : 1.0;

    this.sunLight.intensity = (0.4 + daylight * 1.38) * weatherDim;
    this.tempColor.setHex(WORLD_PALETTE.sunDay).lerp(new THREE.Color(WORLD_PALETTE.sunDusk), dusk * 0.78);
    if (daylight < 0.15) this.tempColor.setHex(WORLD_PALETTE.sunNight);
    this.sunLight.color.copy(this.tempColor);

    this.hemiLight.intensity = (0.48 + daylight * 0.54) * weatherDim;

    const bgHex = this.theme === 'paper' ? WORLD_PALETTE.bgPaper : WORLD_PALETTE.bgDark;
    this.tempColor.setHex(bgHex);
    if (this.theme === 'dark') {
      this.tempColor.lerp(new THREE.Color(0x0b0a08), (1 - daylight) * 0.55);
    } else {
      this.tempColor.lerp(new THREE.Color(0xd5ccbb), (1 - daylight) * 0.42);
    }
    this.scene.background.copy(this.tempColor);
    this.scene.fog.color.copy(this.tempColor);

    // Rain particles
    this.rainLines.visible = isRain || isStorm;
    if (this.rainLines.visible) {
      const pos = this.rainLines.geometry.attributes.position;
      const fall = (isStorm ? 26 : 16) * dt;
      for (let i = 0; i < pos.count; i += 2) {
        let y = pos.getY(i) - fall;
        if (y < 0) y = 26;
        pos.setY(i, y);
        pos.setY(i + 1, y - (isStorm ? 1.8 : 1.2));
      }
      pos.needsUpdate = true;
    }

    // 3. Resources InstancedMeshes (multi-tier conifers, sculpted groves & ore clusters)
    let woodIdx = 0;
    let foodIdx = 0;
    let stoneIdx = 0;
    let oreIdx = 0;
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

    // 4. Buildings synchronization
    const aliveBIds = new Set();
    const litCandidates = [];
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

      if (b.stage === 'complete' && ['campfire', 'house', 'road', 'plaza', 'library', 'observatory', 'power_station', 'telemetry_tower'].includes(b.type)) {
        litCandidates.push(b);
      }
    }
    for (const [id, g] of this.buildingMeshes.entries()) {
      if (!aliveBIds.has(id)) {
        this.scene.remove(g);
        this.buildingMeshes.delete(id);
      }
    }

    // Window & lamp intensity responds naturally to dusk/night
    const lampStrength = Math.max(0, 1 - daylight * 1.1) * (isStorm ? 1.35 : 1.0);
    this.mats.windowWarm.emissiveIntensity = 0.28 + lampStrength * 1.45;

    for (let i = 0; i < MAX_WARM_LIGHTS; i += 1) {
      const pl = this.warmLights[i];
      const b = litCandidates[i];
      if (b) {
        pl.position.set(b.x, b.y + (b.type === 'campfire' ? 1.2 : 2.3), b.z);
        pl.intensity = b.type === 'campfire' ? 4.2 + lampStrength * 6.5 : lampStrength * 8.0;
      } else {
        pl.intensity = 0;
      }
    }

    // 5. Anomaly Monoliths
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

    // 6. Rotating parts
    for (const item of this.rotatingParts) {
      if (!sim.paused) {
        item.obj.rotation[item.axis] += item.speed * dt * sim.speed * 0.5;
      }
    }

    // 7. Citizens InstancedMesh
    this.citizenIndexMap.length = 0;
    let cIdx = 0;
    const activeSpeech = [];
    for (const c of sim.citizens) {
      if (!c.alive || cIdx >= MAX_CITIZENS) continue;
      this.citizenIndexMap.push(c.id);

      const bob = Math.hypot(c.vx, c.vz) > 0.2 ? Math.abs(Math.sin(c.walkPhase)) * 0.065 : 0;
      const ageScale = c.age < 14 ? 0.72 : 1.0;

      this.tempObj.position.set(c.x, c.y + bob, c.z);
      this.tempObj.rotation.set(0, c.heading, 0);
      this.tempObj.scale.setScalar(ageScale);
      this.tempObj.updateMatrix();

      this.citizenBodies.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenMantles.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenHeads.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenPips.setMatrixAt(cIdx, this.tempObj.matrix);

      this.tempObj.position.set(c.x, c.y + 0.01, c.z);
      this.tempObj.rotation.set(0, 0, 0);
      this.tempObj.updateMatrix();
      this.citizenShadows.setMatrixAt(cIdx, this.tempObj.matrix);

      const tunicHex = WORLD_PALETTE.citizenTunics[c.vocation] || WORLD_PALETTE.citizenTunics.forager;
      const mantleHex = WORLD_PALETTE.citizenMantles[c.vocation] || WORLD_PALETTE.citizenMantles.forager;
      const pipHex = WORLD_PALETTE.factionMarkers[c.epistemic.faction] || WORLD_PALETTE.factionMarkers.none;
      this.citizenBodies.setColorAt(cIdx, this.tempColor.setHex(tunicHex));
      this.citizenMantles.setColorAt(cIdx, this.tempColor.setHex(mantleHex));
      this.citizenPips.setColorAt(cIdx, this.tempColor.setHex(pipHex));

      if (c.speech && activeSpeech.length < MAX_SPEECH_MARKERS) {
        activeSpeech.push(c);
      }

      cIdx += 1;
    }
    this.citizenBodies.count = cIdx;
    this.citizenMantles.count = cIdx;
    this.citizenHeads.count = cIdx;
    this.citizenPips.count = cIdx;
    this.citizenShadows.count = cIdx;
    this.citizenBodies.instanceMatrix.needsUpdate = true;
    this.citizenMantles.instanceMatrix.needsUpdate = true;
    this.citizenHeads.instanceMatrix.needsUpdate = true;
    this.citizenPips.instanceMatrix.needsUpdate = true;
    this.citizenShadows.instanceMatrix.needsUpdate = true;
    if (this.citizenBodies.instanceColor) this.citizenBodies.instanceColor.needsUpdate = true;
    if (this.citizenMantles.instanceColor) this.citizenMantles.instanceColor.needsUpdate = true;
    if (this.citizenPips.instanceColor) this.citizenPips.instanceColor.needsUpdate = true;

    // 8. Selection reticle & Follow Cam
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

    if (this.followCitizenId) {
      const targetC = sim.citizens.find((item) => item.id === this.followCitizenId && item.alive);
      if (targetC) {
        const desired = this.tempVec.set(targetC.x, targetC.y + 0.85, targetC.z);
        const delta = desired.clone().sub(this.controls.target).multiplyScalar(Math.min(1, dt * 4.5));
        this.controls.target.add(delta);
        this.camera.position.add(delta);
      } else {
        this.followCitizenId = null;
      }
    }

    // 9. Projected speech markers (non-overlapping, textContent only)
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
      const txt = c.speech.rawText || translateRichEntry(c.speech);
      el.textContent = txt.length > 56 ? `${txt.slice(0, 53)}...` : txt;
    }
  }

  setTheme(theme) {
    this.theme = theme === 'paper' ? 'paper' : 'dark';
  }

  setSelectedEntity(entity) {
    this.selectedEntity = entity;
  }

  setFollowCitizen(citizenId) {
    this.followCitizenId = citizenId || null;
  }

  resetCamera() {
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
    if (moveDist > 6) return;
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
    const v = new THREE.Vector3(c.x, c.y + 0.55, c.z).project(this.camera);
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
      if (this.hidden) return;

      const dt = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
      this.lastFrameMs = nowMs;

      if (!this.sim.paused) {
        this.simAccumulator += dt * this.sim.speed;
        let steps = 0;
        while (this.simAccumulator >= 0.25 && steps < 12) {
          this.sim.step();
          this.simAccumulator -= 0.25;
          steps += 1;
        }
        if (steps > 0 && this.onSimStepped) {
          this.onSimStepped();
        }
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
    this.controls.dispose();
    this.renderer.dispose();
  }
}

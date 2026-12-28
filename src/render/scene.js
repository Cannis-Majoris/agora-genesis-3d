import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  WORLD_HALF,
  WORLD_SIZE,
  WATER_LEVEL,
  getElevation,
  isInRiver,
} from '../sim/world.js';
import { getBuildingProgress } from '../sim/buildings.js';
import { WORLD_PALETTE } from './palette.js';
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
    this.selectedEntity = null; // { kind: 'citizen'|'building'|'monolith', id }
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
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = false; // Lightweight for integrated GPUs
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.updateSize();
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WORLD_PALETTE.bgDark);
    this.scene.fog = new THREE.Fog(WORLD_PALETTE.bgDark, 68, 140);

    const rect = this.canvas.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 16 / 9;
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.5, 220);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 84;
    this.controls.panSpeed = 0.85;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.hemiLight = new THREE.HemisphereLight(
      WORLD_PALETTE.hemiSkyDay,
      WORLD_PALETTE.hemiGroundDay,
      0.85
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(WORLD_PALETTE.sunDay, 1.45);
    this.sunLight.position.set(28, 36, 22);
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight(0xc8b596, 0.38);
    this.fillLight.position.set(-24, 16, -18);
    this.scene.add(this.fillLight);

    // Reusable capped warm point lights for campfires, lanterns, buildings at dusk/night
    for (let i = 0; i < MAX_WARM_LIGHTS; i += 1) {
      const pl = new THREE.PointLight(WORLD_PALETTE.fire, 0, 14, 1.5);
      pl.position.set(0, 2, 0);
      this.scene.add(pl);
      this.warmLights.push(pl);
    }

    // Create tiny reusable speech DOM elements
    for (let i = 0; i < MAX_SPEECH_MARKERS; i += 1) {
      const el = document.createElement('div');
      el.className = 'speech-marker';
      el.style.display = 'none';
      this.speechLayer.appendChild(el);
      this.speechEls.push(el);
    }
  }

  buildTerrain() {
    const segs = 68;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = getElevation(x, z, this.sim.seed);
      pos.setY(i, y);

      const edgeDist = WORLD_HALF - Math.max(Math.abs(x), Math.abs(z));
      if (isInRiver(x, z, 0.35)) {
        c.setHex(WORLD_PALETTE.terrainRiverBank);
      } else if (edgeDist < 2.5) {
        c.setHex(WORLD_PALETTE.terrainEdge);
      } else if (y > 2.2) {
        c.setHex(WORLD_PALETTE.terrainRock);
      } else if (y > 1.45) {
        c.setHex(WORLD_PALETTE.terrainOchre);
      } else if (isInRiver(x, z, 4.8)) {
        c.setHex(WORLD_PALETTE.terrainFertile);
      } else {
        c.setHex(WORLD_PALETTE.terrainGrass);
      }
      // Subtle topographic height shading
      const shade = 0.9 + Math.min(0.18, Math.max(-0.12, (y - 0.5) * 0.08));
      colors[i * 3] = Math.min(1, c.r * shade);
      colors[i * 3 + 1] = Math.min(1, c.g * shade);
      colors[i * 3 + 2] = Math.min(1, c.b * shade);
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: true,
    });
    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.scene.add(this.terrainMesh);

    // Architectural slab plinth underneath terrain
    const baseGeo = new THREE.BoxGeometry(WORLD_SIZE + 1.2, 2.8, WORLD_SIZE + 1.2);
    const baseMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.boundaryWall,
      roughness: 0.95,
      metalness: 0.05,
    });
    this.plinthMesh = new THREE.Mesh(baseGeo, baseMat);
    this.plinthMesh.position.y = -2.1;
    this.scene.add(this.plinthMesh);

    // Matte river water plane
    const waterGeo = new THREE.PlaneGeometry(WORLD_SIZE - 0.4, WORLD_SIZE - 0.4);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.water,
      roughness: 0.35,
      metalness: 0.12,
      transparent: true,
      opacity: 0.88,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = WATER_LEVEL;
    this.scene.add(this.waterMesh);
  }

  buildWorldBoundary() {
    // Stark geometric walls defining the ±42 boundary that curious citizens investigate
    const group = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.boundaryWall,
      roughness: 0.8,
      metalness: 0.12,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.boundaryCap,
      roughness: 0.72,
      metalness: 0.15,
    });
    const lineMat = new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.boundaryLine });

    const h = 1.6;
    const thick = 0.65;
    const sides = [
      { x: 0, z: -WORLD_HALF, w: WORLD_SIZE + thick, d: thick },
      { x: 0, z: WORLD_HALF, w: WORLD_SIZE + thick, d: thick },
      { x: -WORLD_HALF, z: 0, w: thick, d: WORLD_SIZE + thick },
      { x: WORLD_HALF, z: 0, w: thick, d: WORLD_SIZE + thick },
    ];
    for (const s of sides) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(s.w, h, s.d), wallMat);
      wall.position.set(s.x, h * 0.5 - 0.1, s.z);
      group.add(wall);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(s.w + 0.1, 0.16, s.d + 0.1), capMat);
      cap.position.set(s.x, h - 0.05, s.z);
      group.add(cap);

      const rule = new THREE.Mesh(new THREE.BoxGeometry(s.w > s.d ? s.w - 0.4 : 0.08, 0.05, s.d > s.w ? s.d - 0.4 : 0.08), lineMat);
      rule.position.set(s.x, h + 0.04, s.z);
      group.add(rule);
    }

    // Four corner survey pylons
    const pylonGeo = new THREE.BoxGeometry(1.1, 3.2, 1.1);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pylon = new THREE.Mesh(pylonGeo, capMat);
        pylon.position.set(sx * WORLD_HALF, 1.5, sz * WORLD_HALF);
        group.add(pylon);
      }
    }

    this.scene.add(group);
  }

  buildResourceMeshes() {
    const cap = 160;
    const matWoodTrunk = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.trunk, roughness: 0.9 });
    const matWoodCrown = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foliage, roughness: 0.88, flatShading: true });
    const matFood = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foodBush, roughness: 0.85, flatShading: true });
    const matBerry = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.foodBerry, roughness: 0.7 });
    const matStone = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.stone, roughness: 0.9, flatShading: true });
    const matOre = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.ore, roughness: 0.65, metalness: 0.35, flatShading: true });
    const matOreVein = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.oreVein, roughness: 0.45, metalness: 0.55 });

    this.resMeshes = {
      woodTrunk: new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 1.1, 6), matWoodTrunk, cap),
      woodCrown: new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 1.9, 6), matWoodCrown, cap),
      foodBush: new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.55, 0), matFood, cap),
      foodBerry: new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), matBerry, cap),
      stone: new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.68, 0), matStone, cap),
      ore: new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.66, 0), matOre, cap),
      oreVein: new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), matOreVein, cap),
    };

    for (const key of Object.keys(this.resMeshes)) {
      this.resMeshes[key].count = 0;
      this.resMeshes[key].frustumCulled = false;
      this.scene.add(this.resMeshes[key]);
    }
  }

  buildCitizenMeshes() {
    const bodyGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.78, 7);
    bodyGeo.translate(0, 0.39, 0);
    const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.06 });
    this.citizenBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_CITIZENS);
    this.citizenBodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenBodies.frustumCulled = false;
    this.scene.add(this.citizenBodies);

    const headGeo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    headGeo.translate(0, 0.94, 0);
    const headMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.citizenSkin, roughness: 0.68 });
    this.citizenHeads = new THREE.InstancedMesh(headGeo, headMat, MAX_CITIZENS);
    this.citizenHeads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenHeads.frustumCulled = false;
    this.scene.add(this.citizenHeads);

    // Subtle faction/era crown pip above head
    const pipGeo = new THREE.BoxGeometry(0.14, 0.1, 0.14);
    pipGeo.translate(0, 1.18, 0);
    const pipMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.25 });
    this.citizenPips = new THREE.InstancedMesh(pipGeo, pipMat, MAX_CITIZENS);
    this.citizenPips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.citizenPips.frustumCulled = false;
    this.scene.add(this.citizenPips);

    this.citizenIndexMap = [];
  }

  buildRainSystem() {
    const count = 240;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i += 1) {
      const rx = (Math.random() - 0.5) * 62;
      const rz = (Math.random() - 0.5) * 62;
      const ry = Math.random() * 24;
      positions[i * 6] = rx;
      positions[i * 6 + 1] = ry;
      positions[i * 6 + 2] = rz;
      positions[i * 6 + 3] = rx - 0.12;
      positions[i * 6 + 4] = ry - 1.3;
      positions[i * 6 + 5] = rz;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xbcb3a3,
      transparent: true,
      opacity: 0.42,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);
  }

  buildSelectionReticle() {
    const geo = new THREE.RingGeometry(0.55, 0.72, 24);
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

    // Architectural foundation pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(b.radius * 1.45, 0.18, b.radius * 1.45),
      new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.roadStone, roughness: 0.92 })
    );
    pad.position.y = 0.05;
    group.add(pad);

    // Stage 1: Blueprint stakes
    const stakeGroup = new THREE.Group();
    stakeGroup.name = 'stage_blueprint';
    const stakeMat = new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.blueprintStake });
    const stakeGeo = new THREE.BoxGeometry(0.12, 0.65, 0.12);
    const off = b.radius * 0.68;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const s = new THREE.Mesh(stakeGeo, stakeMat);
        s.position.set(sx * off, 0.35, sz * off);
        stakeGroup.add(s);
      }
    }
    group.add(stakeGroup);

    // Stage 2: Scaffolding frame
    const scafGroup = new THREE.Group();
    scafGroup.name = 'stage_scaffolding';
    const scafMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.scaffolding, roughness: 0.88 });
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(b.radius * 1.05, 1.35, b.radius * 1.05),
      new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.timberLight, roughness: 0.9, wireframe: true })
    );
    core.position.y = 0.78;
    scafGroup.add(core);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.1), scafMat);
        post.position.set(sx * off * 0.85, 0.8, sz * off * 0.85);
        scafGroup.add(post);
      }
    }
    group.add(scafGroup);

    // Stage 3: Complete building model
    const doneGroup = new THREE.Group();
    doneGroup.name = 'stage_complete';
    this.populateCompleteBuildingGeometry(doneGroup, b);
    group.add(doneGroup);

    group.position.set(b.x, b.y, b.z);
    return group;
  }

  populateCompleteBuildingGeometry(parent, b) {
    const mTimber = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.timber, roughness: 0.86 });
    const mPlaster = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.plaster, roughness: 0.88 });
    const mStone = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.limestone, roughness: 0.85 });
    const mRoof = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.terracotta, roughness: 0.8, flatShading: true });
    const mIron = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.iron, roughness: 0.55, metalness: 0.45 });
    const mBrass = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.brass, roughness: 0.4, metalness: 0.6 });
    const mFire = new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.fire });

    if (b.type === 'campfire') {
      for (let i = 0; i < 6; i += 1) {
        const ang = (i / 6) * Math.PI * 2;
        const stone = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.28), mStone);
        stone.position.set(Math.cos(ang) * 0.65, 0.16, Math.sin(ang) * 0.65);
        stone.rotation.y = -ang;
        parent.add(stone);
      }
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.82, 5), mFire);
      flame.position.y = 0.52;
      parent.add(flame);
    } else if (b.type === 'shelter') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.45, 1.55, 5), mTimber);
      roof.position.y = 0.82;
      parent.add(roof);
    } else if (b.type === 'farm') {
      const soilMat = new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.96 });
      const cropMat = new THREE.MeshStandardMaterial({ color: 0xb69546, roughness: 0.88 });
      for (let r = -1; r <= 1; r += 1) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.68), soilMat);
        strip.position.set(0, 0.12, r * 1.0);
        parent.add(strip);
        const crop = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.26, 0.42), cropMat);
        crop.position.set(0, 0.3, r * 1.0);
        parent.add(crop);
      }
    } else if (b.type === 'granary') {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 1.85, 8), mPlaster);
      body.position.y = 1.0;
      parent.add(body);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(1.42, 0.9, 8), mRoof);
      cap.position.y = 2.35;
      parent.add(cap);
    } else if (b.type === 'house') {
      const walls = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.45, 1.85), mPlaster);
      walls.position.y = 0.8;
      parent.add(walls);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(1.85, 1.15, 4), mRoof);
      roof.rotation.y = Math.PI * 0.25;
      roof.position.y = 2.08;
      parent.add(roof);
    } else if (b.type === 'road') {
      const paving = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.12, 1.6), mStone);
      paving.position.y = 0.12;
      parent.add(paving);
    } else if (b.type === 'workshop') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 2.0), mStone);
      hall.position.y = 0.82;
      parent.add(hall);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.55, 2.8, 0.55), mIron);
      chimney.position.set(0.85, 1.5, -0.5);
      parent.add(chimney);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.24, 2.25), mRoof);
      roof.position.y = 1.66;
      parent.add(roof);
    } else if (b.type === 'plaza') {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.4, 0.24, 12), mStone);
      disc.position.y = 0.14;
      parent.add(disc);
      const obelisk = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.1, 0.45), mBrass);
      obelisk.position.y = 1.25;
      parent.add(obelisk);
    } else if (b.type === 'library') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.15, 2.4), mPlaster);
      hall.position.y = 1.15;
      parent.add(hall);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.3, 2.75), mStone);
      roof.position.y = 2.35;
      parent.add(roof);
      for (let i = -1; i <= 1; i += 1) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 2.0, 8), mStone);
        col.position.set(i * 1.0, 1.1, 1.38);
        parent.add(col);
      }
    } else if (b.type === 'mill') {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.3, 3.3, 8), mStone);
      tower.position.y = 1.7;
      parent.add(tower);
      const hub = new THREE.Group();
      hub.position.set(0, 2.75, 0.98);
      const sailMat = new THREE.MeshStandardMaterial({ color: WORLD_PALETTE.plaster, roughness: 0.9 });
      for (let i = 0; i < 4; i += 1) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.1, 0.08), mTimber);
        arm.rotation.z = (i * Math.PI) / 2;
        arm.position.set(Math.sin((i * Math.PI) / 2) * -0.95, Math.cos((i * Math.PI) / 2) * 0.95, 0);
        const sail = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 0.04), sailMat);
        sail.position.y = 0.25;
        arm.add(sail);
        hub.add(arm);
      }
      parent.add(hub);
      this.rotatingParts.push({ obj: hub, speed: 0.95, axis: 'z' });
    } else if (b.type === 'observatory') {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.9, 2.0, 12), mStone);
      base.position.y = 1.05;
      parent.add(base);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(1.65, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), mBrass);
      dome.position.y = 2.0;
      parent.add(dome);
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 2.0, 8), mIron);
      scope.position.set(0, 2.8, 1.2);
      scope.rotation.x = Math.PI * 0.34;
      parent.add(scope);
    } else if (b.type === 'power_station') {
      const hall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.9, 2.4), mIron);
      hall.position.y = 1.0;
      parent.add(hall);
      for (const sx of [-0.9, 0.9]) {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.38, 3.6, 8), mStone);
        stack.position.set(sx, 2.0, -0.4);
        parent.add(stack);
      }
      const band = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.22, 2.5), mBrass);
      band.position.y = 1.8;
      parent.add(band);
    } else if (b.type === 'telemetry_tower') {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.85, 5.2, 6), mIron);
      mast.position.y = 2.65;
      parent.add(mast);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.09, 6, 16), mBrass);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 4.6;
      parent.add(ring);
      this.rotatingParts.push({ obj: ring, speed: 0.7, axis: 'z' });
    }
  }

  createMonolithGroup(m) {
    const group = new THREE.Group();
    group.userData = { kind: 'monolith', id: m.id };
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 4.4, 0.42),
      new THREE.MeshStandardMaterial({
        color: WORLD_PALETTE.monolith,
        roughness: 0.22,
        metalness: 0.65,
      })
    );
    body.position.y = 2.2;
    group.add(body);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.98, 0.08, 0.48),
      new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.monolithEdge })
    );
    trim.position.y = 4.0;
    group.add(trim);

    group.position.set(m.x, m.y, m.z);
    return group;
  }

  syncWorldVisuals(dt) {
    const sim = this.sim;

    // 1. Update solar lighting & sky color
    const angle = sim.world.dayProgress * Math.PI * 2;
    const sunY = Math.sin(angle);
    const daylight = Math.max(0, Math.min(1, (sunY + 0.18) / 0.85));
    const dusk = Math.max(0, 1 - Math.abs(sunY) * 3.5);

    this.sunLight.position.set(Math.cos(angle) * 44, Math.max(8, sunY * 42 + 12), 20);
    const isStorm = sim.world.weather === 'storm';
    const isRain = sim.world.weather === 'rain';
    const weatherDim = isStorm ? 0.52 : isRain ? 0.72 : 1.0;

    this.sunLight.intensity = (0.35 + daylight * 1.25) * weatherDim;
    this.tempColor.setHex(WORLD_PALETTE.sunDay).lerp(new THREE.Color(WORLD_PALETTE.sunDusk), dusk * 0.75);
    if (daylight < 0.15) this.tempColor.setHex(WORLD_PALETTE.sunNight);
    this.sunLight.color.copy(this.tempColor);

    this.hemiLight.intensity = (0.42 + daylight * 0.52) * weatherDim;

    const bgHex = this.theme === 'paper' ? WORLD_PALETTE.bgPaper : WORLD_PALETTE.bgDark;
    this.tempColor.setHex(bgHex);
    if (this.theme === 'dark') {
      const nightTint = new THREE.Color(0x0c0b09);
      this.tempColor.lerp(nightTint, (1 - daylight) * 0.65);
    } else {
      const duskPaper = new THREE.Color(0xd7cebe);
      this.tempColor.lerp(duskPaper, (1 - daylight) * 0.5);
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
        if (y < 0) y = 24;
        pos.setY(i, y);
        pos.setY(i + 1, y - (isStorm ? 1.8 : 1.2));
      }
      pos.needsUpdate = true;
    }

    // 2. Resources InstancedMeshes
    let woodIdx = 0;
    let foodIdx = 0;
    let stoneIdx = 0;
    let oreIdx = 0;
    for (const r of sim.world.resources) {
      if (r.amount <= 4) continue;
      const scale = 0.55 + Math.min(0.65, (r.amount / r.maxAmount) * 0.65);
      if (r.type === 'wood' && woodIdx < 160) {
        this.tempObj.position.set(r.x, r.y + 0.55 * scale, r.z);
        this.tempObj.rotation.set(0, 0, 0);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.updateMatrix();
        this.resMeshes.woodTrunk.setMatrixAt(woodIdx, this.tempObj.matrix);

        this.tempObj.position.set(r.x, r.y + 1.55 * scale, r.z);
        this.tempObj.updateMatrix();
        this.resMeshes.woodCrown.setMatrixAt(woodIdx, this.tempObj.matrix);
        woodIdx += 1;
      } else if (r.type === 'food' && foodIdx < 160) {
        this.tempObj.position.set(r.x, r.y + 0.35 * scale, r.z);
        this.tempObj.rotation.set(0, 0, 0);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.updateMatrix();
        this.resMeshes.foodBush.setMatrixAt(foodIdx, this.tempObj.matrix);

        this.tempObj.position.set(r.x + 0.22 * scale, r.y + 0.58 * scale, r.z + 0.16 * scale);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.updateMatrix();
        this.resMeshes.foodBerry.setMatrixAt(foodIdx, this.tempObj.matrix);
        foodIdx += 1;
      } else if (r.type === 'stone' && stoneIdx < 160) {
        this.tempObj.position.set(r.x, r.y + 0.32 * scale, r.z);
        this.tempObj.rotation.set(0.2, r.x * 0.5, 0);
        this.tempObj.scale.set(scale * 1.1, scale * 0.85, scale);
        this.tempObj.updateMatrix();
        this.resMeshes.stone.setMatrixAt(stoneIdx, this.tempObj.matrix);
        stoneIdx += 1;
      } else if (r.type === 'ore' && oreIdx < 160) {
        this.tempObj.position.set(r.x, r.y + 0.38 * scale, r.z);
        this.tempObj.rotation.set(0, r.z * 0.7, 0.25);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.updateMatrix();
        this.resMeshes.ore.setMatrixAt(oreIdx, this.tempObj.matrix);

        this.tempObj.position.set(r.x - 0.18 * scale, r.y + 0.6 * scale, r.z + 0.18 * scale);
        this.tempObj.scale.setScalar(scale);
        this.tempObj.updateMatrix();
        this.resMeshes.oreVein.setMatrixAt(oreIdx, this.tempObj.matrix);
        oreIdx += 1;
      }
    }
    this.resMeshes.woodTrunk.count = woodIdx;
    this.resMeshes.woodCrown.count = woodIdx;
    this.resMeshes.foodBush.count = foodIdx;
    this.resMeshes.foodBerry.count = foodIdx;
    this.resMeshes.stone.count = stoneIdx;
    this.resMeshes.ore.count = oreIdx;
    this.resMeshes.oreVein.count = oreIdx;
    for (const key of Object.keys(this.resMeshes)) {
      this.resMeshes[key].instanceMatrix.needsUpdate = true;
    }

    // 3. Buildings synchronization & progressive stages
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
        sc.scale.y = Math.max(0.25, progress);
      }
      if (dn) dn.visible = b.stage === 'complete';

      if (b.stage === 'complete' && ['campfire', 'house', 'plaza', 'library', 'observatory', 'power_station', 'telemetry_tower'].includes(b.type)) {
        litCandidates.push(b);
      }
    }
    for (const [id, g] of this.buildingMeshes.entries()) {
      if (!aliveBIds.has(id)) {
        this.scene.remove(g);
        this.buildingMeshes.delete(id);
      }
    }

    // Warm lights active at dusk/night
    const lampStrength = Math.max(0, 1 - daylight * 1.15) * (isStorm ? 1.3 : 1.0);
    for (let i = 0; i < MAX_WARM_LIGHTS; i += 1) {
      const pl = this.warmLights[i];
      const b = litCandidates[i];
      if (b) {
        pl.position.set(b.x, b.y + (b.type === 'campfire' ? 1.1 : 2.1), b.z);
        pl.intensity = b.type === 'campfire' ? 3.5 + lampStrength * 6.0 : lampStrength * 7.5;
      } else {
        pl.intensity = 0;
      }
    }

    // 4. Anomaly Monoliths
    const aliveMIds = new Set();
    for (const m of sim.world.monoliths) {
      aliveMIds.add(m.id);
      if (!this.monolithMeshes.has(m.id)) {
        const mg = this.createMonolithGroup(m);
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

    // 5. Rotating building parts
    for (const item of this.rotatingParts) {
      if (!sim.paused) {
        item.obj.rotation[item.axis] += item.speed * dt * sim.speed * 0.5;
      }
    }

    // 6. Citizens InstancedMesh
    this.citizenIndexMap.length = 0;
    let cIdx = 0;
    const activeSpeech = [];
    for (const c of sim.citizens) {
      if (!c.alive || cIdx >= MAX_CITIZENS) continue;
      this.citizenIndexMap.push(c.id);

      const bob = Math.hypot(c.vx, c.vz) > 0.2 ? Math.abs(Math.sin(c.walkPhase)) * 0.08 : 0;
      const ageScale = c.age < 14 ? 0.72 : 1.0;

      this.tempObj.position.set(c.x, c.y + bob, c.z);
      this.tempObj.rotation.set(0, c.heading, 0);
      this.tempObj.scale.setScalar(ageScale);
      this.tempObj.updateMatrix();

      this.citizenBodies.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenHeads.setMatrixAt(cIdx, this.tempObj.matrix);
      this.citizenPips.setMatrixAt(cIdx, this.tempObj.matrix);

      const tunicHex = WORLD_PALETTE.citizenTunics[c.vocation] || WORLD_PALETTE.citizenTunics.forager;
      this.citizenBodies.setColorAt(cIdx, this.tempColor.setHex(tunicHex));

      const pipHex = WORLD_PALETTE.factionMarkers[c.epistemic.faction] || WORLD_PALETTE.factionMarkers.none;
      this.citizenPips.setColorAt(cIdx, this.tempColor.setHex(pipHex));

      if (c.speech && activeSpeech.length < MAX_SPEECH_MARKERS) {
        activeSpeech.push(c);
      }

      cIdx += 1;
    }
    this.citizenBodies.count = cIdx;
    this.citizenHeads.count = cIdx;
    this.citizenPips.count = cIdx;
    this.citizenBodies.instanceMatrix.needsUpdate = true;
    this.citizenHeads.instanceMatrix.needsUpdate = true;
    this.citizenPips.instanceMatrix.needsUpdate = true;
    if (this.citizenBodies.instanceColor) this.citizenBodies.instanceColor.needsUpdate = true;
    if (this.citizenPips.instanceColor) this.citizenPips.instanceColor.needsUpdate = true;

    // 7. Selection reticle & Follow Cam
    let reticlePos = null;
    if (this.selectedEntity) {
      if (this.selectedEntity.kind === 'citizen') {
        const sc = sim.citizens.find((item) => item.id === this.selectedEntity.id && item.alive);
        if (sc) reticlePos = { x: sc.x, y: sc.y + 0.08, z: sc.z, scale: 1.0 };
      } else if (this.selectedEntity.kind === 'building') {
        const sb = sim.buildings.find((item) => item.id === this.selectedEntity.id);
        if (sb) reticlePos = { x: sb.x, y: sb.y + 0.14, z: sb.z, scale: sb.radius * 1.45 };
      } else if (this.selectedEntity.kind === 'monolith') {
        const sm = sim.world.monoliths.find((item) => item.id === this.selectedEntity.id);
        if (sm) reticlePos = { x: sm.x, y: sm.y + 0.12, z: sm.z, scale: 1.8 };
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
        const desired = this.tempVec.set(targetC.x, targetC.y + 0.8, targetC.z);
        const delta = desired.clone().sub(this.controls.target).multiplyScalar(Math.min(1, dt * 4.5));
        this.controls.target.add(delta);
        this.camera.position.add(delta);
      } else {
        this.followCitizenId = null;
      }
    }

    // 8. Projected speech markers (strictly textContent, non-overlapping)
    const rect = this.canvas.getBoundingClientRect();
    const placed = [];
    for (let i = 0; i < MAX_SPEECH_MARKERS; i += 1) {
      const el = this.speechEls[i];
      const c = activeSpeech[i];
      if (!c || rect.width === 0) {
        el.style.display = 'none';
        continue;
      }
      this.tempVec.set(c.x, c.y + 1.85, c.z).project(this.camera);
      if (this.tempVec.z > 1 || this.tempVec.x < -0.92 || this.tempVec.x > 0.92 || this.tempVec.y < -0.92 || this.tempVec.y > 0.92) {
        el.style.display = 'none';
        continue;
      }
      const sx = Math.round((this.tempVec.x * 0.5 + 0.5) * rect.width);
      let sy = Math.round((-this.tempVec.y * 0.5 + 0.5) * rect.height);
      const overlaps = placed.some((p) => Math.abs(p.x - sx) < 160 && Math.abs(p.y - sy) < 22);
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
    this.camera.position.set(28, 26, 30);
    this.controls.target.set(6, 0.8, 2);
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
    if (moveDist > 6) return; // Ignore drags/orbits
    this.pickAtClientPos(e.clientX, e.clientY);
  };

  pickAtClientPos(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Check citizens first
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

    // 2. Check monoliths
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

    // 3. Check buildings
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

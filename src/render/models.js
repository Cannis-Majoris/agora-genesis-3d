import * as THREE from 'three';
import { WORLD_PALETTE } from './palette.js';

function markShadows(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

export function createMaterialLibrary(textures) {
  return {
    stone: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.limestone,
      map: textures.stone,
      bumpMap: textures.stone,
      bumpScale: 0.04,
      roughness: 0.84,
      metalness: 0.04,
    }),
    stoneDark: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.limestoneDark,
      map: textures.stone,
      roughness: 0.9,
      metalness: 0.05,
    }),
    plaster: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.plaster,
      map: textures.plaster,
      bumpMap: textures.plaster,
      bumpScale: 0.015,
      roughness: 0.86,
      metalness: 0.02,
    }),
    timber: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.timber,
      map: textures.timber,
      bumpMap: textures.timber,
      bumpScale: 0.03,
      roughness: 0.84,
      metalness: 0.03,
    }),
    timberDark: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.timberDark,
      map: textures.timber,
      roughness: 0.88,
      metalness: 0.03,
    }),
    canvas: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.canvas,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    roof: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.terracotta,
      map: textures.roof,
      bumpMap: textures.roof,
      bumpScale: 0.05,
      roughness: 0.78,
      metalness: 0.04,
    }),
    iron: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.iron,
      roughness: 0.45,
      metalness: 0.65,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.brass,
      roughness: 0.24,
      metalness: 0.86,
      envMapIntensity: 1.28,
    }),
    plaza: new THREE.MeshStandardMaterial({
      map: textures.plaza,
      roughness: 0.78,
      metalness: 0.06,
    }),
    soil: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.soil,
      roughness: 0.96,
    }),
    wheat: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.wheat,
      roughness: 0.88,
    }),
    fire: new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.fire }),
    ember: new THREE.MeshBasicMaterial({ color: WORLD_PALETTE.ember }),
    windowWarm: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.windowWarm,
      map: textures.windowGrid,
      emissive: WORLD_PALETTE.fire,
      emissiveMap: textures.windowGrid,
      emissiveIntensity: 0.7,
      roughness: 0.28,
      metalness: 0.2,
    }),
    monolith: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.monolith,
      roughness: 0.14,
      metalness: 0.86,
      envMapIntensity: 1.32,
    }),
    monolithTrim: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.brass,
      emissive: WORLD_PALETTE.brassDark,
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.3,
    }),
    concreteLight: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.concreteLight,
      map: textures.plaster,
      roughness: 0.8,
      metalness: 0.04,
    }),
    concreteMid: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.concreteMid,
      map: textures.stone,
      roughness: 0.84,
      metalness: 0.06,
    }),
    concreteDark: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.concreteDark,
      roughness: 0.78,
      metalness: 0.16,
    }),
    asphalt: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.asphalt,
      roughness: 0.92,
      metalness: 0.06,
    }),
    bronze: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.bronze,
      roughness: 0.28,
      metalness: 0.82,
      envMapIntensity: 1.25,
    }),
    glassWarm: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.glassWarm,
      map: textures.glassFacade,
      roughness: 0.16,
      metalness: 0.62,
      envMapIntensity: 1.35,
    }),
    solarPanel: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.solarPanel,
      map: textures.glassFacade,
      roughness: 0.22,
      metalness: 0.64,
      envMapIntensity: 1.28,
    }),
    climateGreen: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.climateGreen,
      roughness: 0.86,
      metalness: 0.02,
    }),
    crimson: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.foodBerry,
      roughness: 0.52,
      metalness: 0.1,
    }),
    fusionCore: new THREE.MeshStandardMaterial({
      color: WORLD_PALETTE.fusionCore,
      emissive: WORLD_PALETTE.fire,
      emissiveIntensity: 1.05,
      roughness: 0.22,
      metalness: 0.4,
    }),
  };
}

export function buildCompleteBuilding(parent, b, mats, rotatingParts) {
  if (b.type === 'campfire') {
    const bed = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.12, 16), mats.stoneDark);
    bed.position.y = 0.08;
    parent.add(bed);
    for (let i = 0; i < 9; i += 1) {
      const ang = (i / 9) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 1), mats.stone);
      rock.scale.set(1.2, 0.75, 0.95);
      rock.position.set(Math.cos(ang) * 0.74, 0.2, Math.sin(ang) * 0.74);
      rock.rotation.y = -ang;
      parent.add(rock);
    }
    for (let i = 0; i < 4; i += 1) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.95, 8), mats.timberDark);
      log.position.y = 0.22;
      log.rotation.z = Math.PI * 0.42;
      log.rotation.y = (i * Math.PI) / 4;
      parent.add(log);
    }
    const innerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.78, 8), mats.fire);
    innerFlame.position.y = 0.56;
    parent.add(innerFlame);
    const outerFlame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.52, 8), mats.ember);
    outerFlame.position.y = 0.4;
    parent.add(outerFlame);
  } else if (b.type === 'shelter') {
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.14, 2.0), mats.timberDark);
    deck.position.y = 0.11;
    parent.add(deck);
    // A-frame tent canopy
    const leftSlope = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 1.5), mats.canvas);
    leftSlope.position.set(0, 0.78, -0.45);
    leftSlope.rotation.x = 0.72;
    parent.add(leftSlope);
    const rightSlope = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.08, 1.5), mats.canvas);
    rightSlope.position.set(0, 0.78, 0.45);
    rightSlope.rotation.x = -0.72;
    parent.add(rightSlope);
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.5, 8), mats.timber);
    ridge.rotation.z = Math.PI * 0.5;
    ridge.position.y = 1.3;
    parent.add(ridge);
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-0.9, 0.9]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.65, 7), mats.timber);
        pole.position.set(sx, 0.72, sz * 0.5);
        pole.rotation.x = sz > 0 ? -0.62 : 0.62;
        parent.add(pole);
      }
    }
  } else if (b.type === 'farm') {
    // Dry stone low border
    const wallW = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 0.2), mats.stoneDark);
    wallW.position.set(0, 0.16, -1.9);
    parent.add(wallW);
    const wallE = wallW.clone();
    wallE.position.z = 1.9;
    parent.add(wallE);
    // Furrows and lush wheat rows
    for (let r = -2; r <= 2; r += 1) {
      const soil = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 0.48), mats.soil);
      soil.position.set(0, 0.12, r * 0.68);
      parent.add(soil);
      const wheat = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.34, 0.32), mats.wheat);
      wheat.position.set(0, 0.34, r * 0.68);
      parent.add(wheat);
    }
    // Water trough
    const trough = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.32, 1.2), mats.timber);
    trough.position.set(2.05, 0.22, 0);
    parent.add(trough);
  } else if (b.type === 'granary') {
    // Elevated stone foundation piers
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.32), mats.stoneDark);
      pier.position.set(Math.cos(a) * 0.92, 0.2, Math.sin(a) * 0.92);
      parent.add(pier);
    }
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.22, 1.26, 0.18, 20), mats.stone);
    base.position.y = 0.42;
    parent.add(base);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.18, 1.85, 20), mats.plaster);
    body.position.y = 1.42;
    parent.add(body);
    for (const hy of [0.88, 1.48, 2.02]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.045, 8, 24), mats.timberDark);
      hoop.rotation.x = Math.PI * 0.5;
      hoop.position.y = hy;
      parent.add(hoop);
    }
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.48, 1.05, 20), mats.roof);
    roof.position.y = 2.86;
    parent.add(roof);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mats.brass);
    finial.position.y = 3.44;
    parent.add(finial);
  } else if (b.type === 'house') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.3, 2.15), mats.stoneDark);
    plinth.position.y = 0.18;
    parent.add(plinth);
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2.25, 1.48, 1.92), mats.plaster);
    walls.position.y = 1.06;
    parent.add(walls);
    // Half-timbered corner beams
    for (const sx of [-1.13, 1.13]) {
      for (const sz of [-0.96, 0.96]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.52, 0.11), mats.timberDark);
        beam.position.set(sx, 1.06, sz);
        parent.add(beam);
      }
    }
    // Pitched roof slopes
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.14, 1.48), mats.roof);
    roofL.position.set(0, 2.18, -0.52);
    roofL.rotation.x = 0.58;
    parent.add(roofL);
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.14, 1.48), mats.roof);
    roofR.position.set(0, 2.18, 0.52);
    roofR.rotation.x = -0.58;
    parent.add(roofR);
    // Ridge beam & chimney
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(2.72, 0.14, 0.16), mats.roof);
    ridge.position.y = 2.6;
    parent.add(ridge);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.9, 0.36), mats.stone);
    chimney.position.set(0.68, 2.55, -0.35);
    parent.add(chimney);
    // Door + warm lit windows
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.85, 0.08), mats.timberDark);
    door.position.set(-0.32, 0.72, 0.97);
    parent.add(door);
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.08), mats.windowWarm);
    win1.position.set(0.48, 1.15, 0.97);
    parent.add(win1);
    const win2 = win1.clone();
    win2.position.set(1.13, 1.15, 0);
    win2.rotation.y = Math.PI * 0.5;
    parent.add(win2);
  } else if (b.type === 'road') {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.16, 1.75), mats.stone);
    slab.position.y = 0.1;
    parent.add(slab);
    for (const sz of [-0.92, 0.92]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(4.65, 0.22, 0.14), mats.stoneDark);
      curb.position.set(0, 0.13, sz);
      parent.add(curb);
    }
    // Two architectural streetlamps
    for (const sx of [-1.7, 1.7]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.55, 8), mats.iron);
      post.position.set(sx, 0.9, 0.92);
      parent.add(post);
      const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.2), mats.windowWarm);
      lantern.position.set(sx, 1.72, 0.92);
      parent.add(lantern);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.14, 4), mats.iron);
      cap.position.set(sx, 1.9, 0.92);
      cap.rotation.y = Math.PI * 0.25;
      parent.add(cap);
    }
  } else if (b.type === 'workshop') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.26, 2.5), mats.stoneDark);
    plinth.position.y = 0.15;
    parent.add(plinth);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(2.7, 1.6, 2.05), mats.stone);
    hall.position.set(-0.15, 1.06, -0.1);
    parent.add(hall);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.22, 2.4), mats.roof);
    roof.position.set(-0.15, 1.95, -0.1);
    parent.add(roof);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.56, 3.1, 0.56), mats.stoneDark);
    chimney.position.set(0.95, 1.75, -0.65);
    parent.add(chimney);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.7), mats.iron);
    cap.position.set(0.95, 3.34, -0.65);
    parent.add(cap);
    // Warm forge alcove
    const forge = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 0.5), mats.ember);
    forge.position.set(0.95, 0.56, 0.35);
    parent.add(forge);
    // Awning
    const awning = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.08, 1.0), mats.timber);
    awning.position.set(-0.1, 1.38, 1.2);
    awning.rotation.x = 0.28;
    parent.add(awning);
  } else if (b.type === 'plaza') {
    const step1 = new THREE.Mesh(new THREE.CylinderGeometry(3.65, 3.85, 0.2, 32), mats.stoneDark);
    step1.position.y = 0.12;
    parent.add(step1);
    const step2 = new THREE.Mesh(new THREE.CylinderGeometry(3.25, 3.35, 0.16, 32), mats.plaza);
    step2.position.y = 0.28;
    parent.add(step2);
    // Classical colonnade arc (8 fluted columns)
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, 1.7, 12), mats.plaster);
      col.position.set(Math.cos(a) * 2.85, 1.2, Math.sin(a) * 2.85);
      parent.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.32), mats.stone);
      cap.position.set(Math.cos(a) * 2.85, 2.08, Math.sin(a) * 2.85);
      parent.add(cap);
    }
    // Central sundial plinth & brass armillary gnomon
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.52, 0.9, 12), mats.stone);
    ped.position.y = 0.8;
    parent.add(ped);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.045, 10, 28), mats.brass);
    ring.position.y = 1.65;
    ring.rotation.x = 0.35;
    parent.add(ring);
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 1.15, 8), mats.brass);
    needle.position.y = 1.65;
    needle.rotation.z = 0.4;
    parent.add(needle);
    rotatingParts.push({ obj: ring, speed: 0.25, axis: 'y' });
  } else if (b.type === 'library') {
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.22, 3.3), mats.stoneDark);
    base1.position.y = 0.12;
    parent.add(base1);
    const base2 = new THREE.Mesh(new THREE.BoxGeometry(3.65, 0.18, 2.95), mats.stone);
    base2.position.y = 0.32;
    parent.add(base2);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(3.15, 2.25, 2.25), mats.plaster);
    hall.position.set(0, 1.52, -0.18);
    parent.add(hall);
    // Grand 6-column portico
    for (let i = 0; i < 6; i += 1) {
      const cx = -1.35 + i * 0.54;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.135, 2.15, 14), mats.stone);
      col.position.set(cx, 1.48, 1.25);
      parent.add(col);
    }
    const entablature = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.28, 3.05), mats.stone);
    entablature.position.set(0, 2.72, 0.08);
    parent.add(entablature);
    // Classical pediment
    const pedGeo = new THREE.ConeGeometry(1.85, 0.72, 4);
    pedGeo.rotateY(Math.PI * 0.25);
    const ped = new THREE.Mesh(pedGeo, mats.roof);
    ped.scale.set(1.42, 1.0, 1.18);
    ped.position.set(0, 3.22, 0.08);
    parent.add(ped);
    // Warm illuminated archive doorway
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.25, 0.1), mats.windowWarm);
    door.position.set(0, 1.04, 0.96);
    parent.add(door);
  } else if (b.type === 'mill') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.62, 0.34, 16), mats.stoneDark);
    base.position.y = 0.2;
    parent.add(base);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 1.38, 3.5, 16), mats.plaster);
    tower.position.y = 2.08;
    parent.add(tower);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.38, 1.38, 0.12, 16), mats.timberDark);
    balcony.position.y = 1.65;
    parent.add(balcony);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.12, 0.95, 16), mats.roof);
    cap.position.y = 4.26;
    parent.add(cap);
    const hub = new THREE.Group();
    hub.position.set(0, 3.35, 1.04);
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.35, 12), mats.iron);
    axle.rotation.x = Math.PI * 0.5;
    hub.add(axle);
    for (let i = 0; i < 4; i += 1) {
      const armGroup = new THREE.Group();
      armGroup.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.35, 0.08), mats.timberDark);
      spar.position.y = 1.15;
      armGroup.add(spar);
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.54, 1.72, 0.03), mats.canvas);
      sail.position.set(0.28, 1.3, 0.03);
      armGroup.add(sail);
      hub.add(armGroup);
    }
    parent.add(hub);
    rotatingParts.push({ obj: hub, speed: 0.95, axis: 'z' });
  } else if (b.type === 'observatory') {
    const podium = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.32, 0.32, 16), mats.stoneDark);
    podium.position.y = 0.18;
    parent.add(podium);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.85, 1.98, 2.1, 16), mats.stone);
    drum.position.y = 1.38;
    parent.add(drum);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.075, 8, 32), mats.brass);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.y = 2.45;
    parent.add(ring);
    const domeGroup = new THREE.Group();
    domeGroup.position.y = 2.45;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.78, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      mats.brass
    );
    domeGroup.add(dome);
    const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.22, 2.35, 12), mats.iron);
    scope.position.set(0, 1.05, 1.18);
    scope.rotation.x = Math.PI * 0.34;
    domeGroup.add(scope);
    const lensBand = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.03, 8, 16), mats.brass);
    lensBand.position.set(0, 1.62, 2.15);
    lensBand.rotation.x = Math.PI * 0.34;
    domeGroup.add(lensBand);
    parent.add(domeGroup);
    rotatingParts.push({ obj: domeGroup, speed: 0.14, axis: 'y' });
  } else if (b.type === 'power_station') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.28, 2.9), mats.stoneDark);
    plinth.position.y = 0.16;
    parent.add(plinth);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.0, 2.5), mats.iron);
    hall.position.y = 1.28;
    parent.add(hall);
    const band = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.18, 2.62), mats.brass);
    band.position.y = 2.18;
    parent.add(band);
    for (let i = -1; i <= 1; i += 1) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.08), mats.windowWarm);
      win.position.set(i * 1.0, 1.28, 1.26);
      parent.add(win);
    }
    for (const sx of [-1.05, 1.05]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 3.85, 16), mats.stone);
      stack.position.set(sx, 2.35, -0.55);
      parent.add(stack);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 16), mats.brass);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(sx, 3.9, -0.55);
      parent.add(collar);
    }
  } else if (b.type === 'telemetry_tower') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.45, 0.55, 12), mats.stoneDark);
    base.position.y = 0.28;
    parent.add(base);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.65, 5.4, 12), mats.iron);
    mast.position.y = 3.0;
    parent.add(mast);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.72, 0.22, 16), mats.stone);
    deck.position.y = 3.85;
    parent.add(deck);
    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.06, 10, 32), mats.brass);
    outerRing.position.y = 4.95;
    parent.add(outerRing);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.05, 10, 28), mats.brass);
    innerRing.position.y = 4.95;
    innerRing.rotation.x = Math.PI * 0.5;
    parent.add(innerRing);
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 1), mats.windowWarm);
    beacon.position.y = 4.95;
    parent.add(beacon);
    rotatingParts.push({ obj: outerRing, speed: 0.65, axis: 'y' });
    rotatingParts.push({ obj: innerRing, speed: -0.9, axis: 'x' });
  } else if (b.type === 'apartment') {
    const podium = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.3, 2.7), mats.concreteDark);
    podium.position.y = 0.16;
    parent.add(podium);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.85, 3.85, 2.25), mats.concreteLight);
    tower.position.y = 2.22;
    parent.add(tower);
    for (let f = 0; f < 4; f += 1) {
      const fy = 0.95 + f * 0.85;
      const band = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.1, 2.36), mats.concreteDark);
      band.position.y = fy - 0.25;
      parent.add(band);
      const winF = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.32, 0.08), f % 2 === 0 ? mats.windowWarm : mats.glassWarm);
      winF.position.set(0, fy, 1.14);
      parent.add(winF);
      const winB = winF.clone();
      winB.position.z = -1.14;
      parent.add(winB);
      const winS = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 1.85), f === 1 ? mats.windowWarm : mats.glassWarm);
      winS.position.set(1.44, fy, 0);
      parent.add(winS);
    }
    const penthouse = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.55, 1.35), mats.concreteMid);
    penthouse.position.set(-0.2, 4.42, -0.15);
    parent.add(penthouse);
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(2.92, 0.12, 2.32), mats.bronze);
    terrace.position.y = 4.18;
    parent.add(terrace);
    const green = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 1.05), mats.climateGreen);
    green.position.set(0.75, 4.3, 0.3);
    parent.add(green);
  } else if (b.type === 'parliament') {
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.26, 4.2), mats.concreteDark);
    step1.position.y = 0.14;
    parent.add(step1);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.22, 3.7), mats.stone);
    step2.position.y = 0.36;
    parent.add(step2);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.9, 2.8), mats.concreteLight);
    wing.position.set(0, 1.4, -0.2);
    parent.add(wing);
    for (let i = 0; i < 8; i += 1) {
      const cx = -1.75 + i * 0.5;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.115, 1.85, 12), mats.stone);
      col.position.set(cx, 1.38, 1.38);
      parent.add(col);
    }
    const frieze = new THREE.Mesh(new THREE.BoxGeometry(4.35, 0.22, 3.1), mats.bronze);
    frieze.position.set(0, 2.42, 0.05);
    parent.add(frieze);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.28, 0.85, 24), mats.stone);
    drum.position.set(0, 2.95, -0.15);
    parent.add(drum);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(1.14, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5),
      mats.bronze
    );
    dome.position.set(0, 3.35, -0.15);
    parent.add(dome);
    const oculus = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.42, 12), mats.windowWarm);
    oculus.position.set(0, 4.52, -0.15);
    parent.add(oculus);
    const portal = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.1), mats.windowWarm);
    portal.position.set(0, 1.02, 1.22);
    parent.add(portal);
  } else if (b.type === 'university') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.24, 3.6), mats.concreteDark);
    base.position.y = 0.13;
    parent.add(base);
    const hallL = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.55, 2.65), mats.concreteLight);
    hallL.position.set(-1.35, 1.5, -0.1);
    parent.add(hallL);
    const hallR = new THREE.Mesh(new THREE.BoxGeometry(1.55, 2.15, 2.65), mats.concreteLight);
    hallR.position.set(1.35, 1.3, -0.1);
    parent.add(hallR);
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.95, 1.45), mats.glassWarm);
    bridge.position.set(0, 1.85, -0.1);
    parent.add(bridge);
    const bandL = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 2.72), mats.bronze);
    bandL.position.set(-1.35, 2.8, -0.1);
    parent.add(bandL);
    const bandR = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 2.72), mats.bronze);
    bandR.position.set(1.35, 2.4, -0.1);
    parent.add(bandR);
    for (const sx of [-1.35, 1.35]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.08), mats.windowWarm);
      win.position.set(sx, 1.42, 1.24);
      parent.add(win);
    }
    const courtyard = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.12, 1.8), mats.climateGreen);
    courtyard.position.set(0, 0.3, 0.45);
    parent.add(courtyard);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 8, 24), mats.brass);
    ring.position.set(0, 2.85, -0.1);
    parent.add(ring);
    rotatingParts.push({ obj: ring, speed: 0.42, axis: 'y' });
  } else if (b.type === 'hospital') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 3.4), mats.concreteDark);
    base.position.y = 0.13;
    parent.add(base);
    const body = new THREE.Mesh(new THREE.BoxGeometry(3.75, 2.45, 2.5), mats.plaster);
    body.position.set(0, 1.46, -0.1);
    parent.add(body);
    const topBand = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.2, 2.6), mats.concreteMid);
    topBand.position.set(0, 2.68, -0.1);
    parent.add(topBand);
    for (const wy of [1.05, 1.85]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.34, 0.08), mats.windowWarm);
      strip.position.set(0, wy, 1.16);
      parent.add(strip);
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.9), mats.concreteDark);
    canopy.position.set(0, 0.92, 1.45);
    parent.add(canopy);
    // Warm terracotta medical cross emblem on roof parapet
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.26, 0.14), mats.crimson);
    crossH.position.set(0, 3.12, 1.18);
    parent.add(crossH);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.88, 0.14), mats.crimson);
    crossV.position.set(0, 3.12, 1.18);
    parent.add(crossV);
    const helipad = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.78, 0.08, 20), mats.asphalt);
    helipad.position.set(-0.7, 2.82, -0.2);
    parent.add(helipad);
  } else if (b.type === 'exchange') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.28, 3.4), mats.concreteDark);
    base.position.y = 0.15;
    parent.add(base);
    const atrium = new THREE.Mesh(new THREE.BoxGeometry(3.15, 1.5, 2.75), mats.stone);
    atrium.position.y = 1.02;
    parent.add(atrium);
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.15, 3.65, 1.85), mats.glassWarm);
    tower.position.set(0, 3.35, -0.1);
    parent.add(tower);
    for (let f = 0; f < 4; f += 1) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.12, 1.94), mats.bronze);
      m.position.set(0, 2.1 + f * 0.82, -0.1);
      parent.add(m);
    }
    const litF = new THREE.Mesh(new THREE.BoxGeometry(1.72, 2.8, 0.06), mats.windowWarm);
    litF.position.set(0, 3.3, 0.84);
    parent.add(litF);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.12, 1.45, 8), mats.brass);
    spire.position.set(0, 5.85, -0.1);
    parent.add(spire);
  } else if (b.type === 'datacenter') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.26, 3.2), mats.concreteDark);
    base.position.y = 0.14;
    parent.add(base);
    const shell = new THREE.Mesh(new THREE.BoxGeometry(3.55, 2.15, 2.6), mats.asphalt);
    shell.position.y = 1.32;
    parent.add(shell);
    for (let i = -3; i <= 3; i += 1) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.02, 2.74), mats.bronze);
      fin.position.set(i * 0.48, 1.32, 0);
      parent.add(fin);
    }
    const ledBand = new THREE.Mesh(new THREE.BoxGeometry(3.62, 0.14, 0.08), mats.windowWarm);
    ledBand.position.set(0, 1.95, 1.32);
    parent.add(ledBand);
    for (const sx of [-1.05, 0, 1.05]) {
      const chiller = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.58, 12), mats.concreteMid);
      chiller.position.set(sx, 2.68, -0.35);
      parent.add(chiller);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 1.5, 8), mats.brass);
    mast.position.set(1.25, 3.15, 0.65);
    parent.add(mast);
  } else if (b.type === 'media_hub') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.24, 3.0), mats.concreteDark);
    base.position.y = 0.13;
    parent.add(base);
    const studio = new THREE.Mesh(new THREE.BoxGeometry(3.1, 2.0, 2.3), mats.concreteMid);
    studio.position.y = 1.24;
    parent.add(studio);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.1, 0.1), mats.windowWarm);
    screen.position.set(0, 1.38, 1.17);
    parent.add(screen);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.18, 2.42), mats.bronze);
    frame.position.y = 2.28;
    parent.add(frame);
    const dishGroup = new THREE.Group();
    dishGroup.position.set(0, 2.55, 0);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.35, 10), mats.iron);
    stalk.position.y = 0.62;
    dishGroup.add(stalk);
    const dish = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.36, 16, 1, true), mats.concreteLight);
    dish.position.set(0, 1.38, 0.22);
    dish.rotation.x = Math.PI * 0.68;
    dishGroup.add(dish);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), mats.ember);
    beacon.position.set(0, 1.52, 0.56);
    dishGroup.add(beacon);
    parent.add(dishGroup);
    rotatingParts.push({ obj: dishGroup, speed: 0.32, axis: 'y' });
  } else if (b.type === 'solar_grid') {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.16, 3.4), mats.concreteDark);
    pad.position.y = 0.09;
    parent.add(pad);
    for (const sz of [-0.95, 0.0, 0.95]) {
      for (const sx of [-1.15, 0.0, 1.15]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.55, 6), mats.iron);
        leg.position.set(sx, 0.36, sz);
        parent.add(leg);
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.06, 0.68), mats.solarPanel);
        panel.position.set(sx, 0.66, sz);
        panel.rotation.x = 0.34;
        parent.add(panel);
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.04, 0.7), mats.bronze);
        trim.position.set(sx, 0.63, sz);
        trim.rotation.x = 0.34;
        parent.add(trim);
      }
    }
    const inverter = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 0.45), mats.concreteMid);
    inverter.position.set(1.52, 0.48, -1.25);
    parent.add(inverter);
  } else if (b.type === 'avenue') {
    const slab = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.14, 1.95), mats.asphalt);
    slab.position.y = 0.09;
    parent.add(slab);
    for (let i = -2; i <= 2; i += 1) {
      const dash = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.04, 0.08), mats.plaster);
      dash.position.set(i * 0.92, 0.16, 0);
      parent.add(dash);
    }
    for (const sz of [-1.06, 1.06]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(4.82, 0.2, 0.2), mats.concreteMid);
      curb.position.set(0, 0.12, sz);
      parent.add(curb);
    }
    for (const sx of [-1.7, 1.7]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 1.85, 8), mats.iron);
      post.position.set(sx, 1.02, 1.06);
      parent.add(post);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.48), mats.iron);
      arm.position.set(sx, 1.92, 0.85);
      parent.add(arm);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.26), mats.windowWarm);
      lamp.position.set(sx, 1.88, 0.68);
      parent.add(lamp);
    }
  } else if (b.type === 'climate_lab') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.38, 0.26, 20), mats.concreteDark);
    base.position.y = 0.14;
    parent.add(base);
    const hall = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.88, 1.5, 20), mats.climateGreen);
    hall.position.y = 1.0;
    parent.add(hall);
    const bioDome = new THREE.Mesh(
      new THREE.SphereGeometry(1.72, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      mats.glassWarm
    );
    bioDome.position.y = 1.72;
    parent.add(bioDome);
    const rib1 = new THREE.Mesh(new THREE.TorusGeometry(1.76, 0.055, 8, 28), mats.bronze);
    rib1.position.y = 1.72;
    parent.add(rib1);
    const rib2 = rib1.clone();
    rib2.rotation.y = Math.PI * 0.5;
    parent.add(rib2);
    const scrubber = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 2.4, 12), mats.concreteLight);
    scrubber.position.set(1.55, 1.38, -0.75);
    parent.add(scrubber);
    const fan = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 6, 12), mats.brass);
    fan.rotation.x = Math.PI * 0.5;
    fan.position.set(1.55, 2.6, -0.75);
    parent.add(fan);
    rotatingParts.push({ obj: fan, speed: 1.8, axis: 'z' });
  } else if (b.type === 'fusion_plant') {
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.32, 3.8), mats.concreteDark);
    base.position.y = 0.17;
    parent.add(base);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(3.8, 1.15, 3.2), mats.concreteMid);
    hall.position.y = 0.9;
    parent.add(hall);
    const torusChamber = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.42, 14, 32), mats.bronze);
    torusChamber.rotation.x = Math.PI * 0.5;
    torusChamber.position.y = 2.05;
    parent.add(torusChamber);
    const coreGlow = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.16, 10, 28), mats.fusionCore);
    coreGlow.rotation.x = Math.PI * 0.5;
    coreGlow.position.y = 2.05;
    parent.add(coreGlow);
    const containmentRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.06, 8, 32), mats.brass);
    containmentRing.position.y = 2.3;
    parent.add(containmentRing);
    const coreOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), mats.fusionCore);
    coreOrb.position.y = 2.28;
    parent.add(coreOrb);
    for (const sx of [-1.45, 1.45]) {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 14), mats.concreteLight);
      stack.position.set(sx, 2.05, -1.05);
      parent.add(stack);
    }
    rotatingParts.push({ obj: containmentRing, speed: 1.05, axis: 'y' });
    rotatingParts.push({ obj: coreOrb, speed: -1.4, axis: 'y' });
  }

  markShadows(parent, true, true);
}

export function createMonolithModel(m, mats, rotatingParts) {
  const group = new THREE.Group();
  group.userData = { kind: 'monolith', id: m.id };

  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 1.15, 0.22, 16), mats.stoneDark);
  socket.position.y = 0.1;
  group.add(socket);

  const datum = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.035, 8, 32), mats.monolithTrim);
  datum.rotation.x = Math.PI * 0.5;
  datum.position.y = 0.22;
  group.add(datum);

  const stele = new THREE.Mesh(new THREE.BoxGeometry(0.92, 4.45, 0.4), mats.monolith);
  stele.position.y = 2.65;
  group.add(stele);

  for (const ty of [1.4, 2.75, 4.1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.045, 0.44), mats.monolithTrim);
    band.position.y = ty;
    group.add(band);
  }

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.03, 8, 32), mats.monolithTrim);
  halo.position.y = 4.1;
  halo.rotation.x = Math.PI * 0.36;
  group.add(halo);
  rotatingParts.push({ obj: halo, speed: 0.45, axis: 'z' });

  markShadows(group, true, true);
  group.position.set(m.x, m.y, m.z);
  return group;
}

export function createRiverBridge(cx, z, y, mats) {
  const group = new THREE.Group();
  const span = 6.8;
  // Arched stone abutments
  for (const sx of [-span * 0.5, span * 0.5]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 2.1), mats.stoneDark);
    pier.position.set(sx, 0.25, 0);
    group.add(pier);
  }
  // Curved plank deck segments
  const segs = 9;
  for (let i = 0; i < segs; i += 1) {
    const t = i / (segs - 1) - 0.5;
    const x = t * span;
    const archY = 0.55 + Math.cos(t * Math.PI) * 0.55;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(span / segs + 0.08, 0.14, 1.85), mats.timber);
    plank.position.set(x, archY, 0);
    plank.rotation.z = -Math.sin(t * Math.PI) * 0.22;
    group.add(plank);
    if (i % 2 === 0) {
      for (const sz of [-0.84, 0.84]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.58, 0.09), mats.timberDark);
        post.position.set(x, archY + 0.32, sz);
        group.add(post);
      }
    }
  }
  // Handrails
  for (const sz of [-0.84, 0.84]) {
    const rail = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.045, 6, 24, Math.PI * 0.52), mats.timberDark);
    rail.position.set(0, -3.15, sz);
    rail.rotation.z = Math.PI * 0.24;
    group.add(rail);
  }
  markShadows(group, true, true);
  group.position.set(cx, y, z);
  return group;
}

export function createStoneBridge(cx, z, y, mats) {
  const group = new THREE.Group();
  const span = 7.4;
  for (const sx of [-span * 0.5, span * 0.5]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.0, 2.5), mats.stoneDark);
    pier.position.set(sx, 0.3, 0);
    group.add(pier);
  }
  const segs = 11;
  for (let i = 0; i < segs; i += 1) {
    const t = i / (segs - 1) - 0.5;
    const x = t * span;
    const archY = 0.65 + Math.cos(t * Math.PI) * 0.72;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(span / segs + 0.1, 0.2, 2.25), mats.stone);
    slab.position.set(x, archY, 0);
    slab.rotation.z = -Math.sin(t * Math.PI) * 0.24;
    group.add(slab);
    for (const sz of [-1.05, 1.05]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(span / segs + 0.08, 0.42, 0.16), mats.stoneDark);
      parapet.position.set(x, archY + 0.28, sz);
      parapet.rotation.z = -Math.sin(t * Math.PI) * 0.24;
      group.add(parapet);
    }
  }
  // Brass lanterns at bridge entrances
  for (const sx of [-span * 0.46, span * 0.46]) {
    for (const sz of [-1.05, 1.05]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.15, 8), mats.iron);
      post.position.set(sx, 1.32, sz);
      group.add(post);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.16), mats.windowWarm);
      lamp.position.set(sx, 1.96, sz);
      group.add(lamp);
    }
  }
  markShadows(group, true, true);
  group.position.set(cx, y, z);
  return group;
}

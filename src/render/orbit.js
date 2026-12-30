import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createRng } from '../sim/rng.js';
import { SITES } from '../sim/planet.js';

const rad = Math.PI / 180;
const places = SITES.map(({ lat, lon }) =>
  new THREE.Vector3().setFromSphericalCoords(1, (90 - lat) * rad, lon * rad));

// Sample in 3D to avoid seams at the poles and the antimeridian.
function noiseVolume(rng) {
  const size = 64;
  const bytes = new Uint8Array(size ** 3);
  for (let i = 0; i < bytes.length; i++) bytes[i] = rng.int(0,255);
  const texture = new THREE.Data3DTexture(bytes, size, size, size);
  texture.format = THREE.RedFormat;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

const vertexShader = `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`;
const fragmentShader = `
  precision highp sampler3D;
  uniform sampler3D noiseMap;
  uniform vec3 sites[6];
  uniform vec3 sun;
  uniform float drift;
  varying vec3 vPos;
  float field(vec3 p) {
    float f = 0.;
    float w = .51;
    for (int i=0; i<6; i++) {
      f += w * texture(noiseMap, p).r;
      p = p.yzx * 2.07 + vec3(.23,.18,.51);
      w *= .51;
    }
    return f;
  }
  void main(){
    vec3 n = normalize(vPos);
    vec3 v = normalize(cameraPosition - vPos);
    float rim = 1. - clamp(dot(n,v),0.,1.);
    float light = dot(n,sun);
    float day = smoothstep(-.22,.42,light);
    float lat = abs(n.y);
    float core = 0.;
    for (int i=0; i<6; i++) core = max(core,dot(n, sites[i]));
    float rough = field(n*.45+.4);
    float h = field(n*.058+.51) + .25*smoothstep(.88,.999,core) + (rough-.5)*.24;
    float land = smoothstep(.605,.612,h);
    vec3 ocean = mix(vec3(.095,.10,.092),vec3(.19,.195,.175),smoothstep(.48,.62,h));
    vec3 plains = mix(vec3(.20,.26,.17),vec3(.52,.38,.22),
                      smoothstep(.22,.46,lat)*(1.-smoothstep(.48,.72,lat)) + (rough-.5)*.58);
    vec3 ground = mix(vec3(.66,.56,.38),plains,smoothstep(.608,.644,h));
    ground = mix(ground,vec3(.32,.29,.26),smoothstep(.73,.88,h));
    float ice = smoothstep(.88,.97,lat + (rough-.5)*.22 + max(0.,h-.78)*.42);
    vec3 color = mix(ocean, ground*(.54+rough*.75),land);
    color = mix(color, vec3(.84,.81,.76),ice);
    color *= .22 + day*(.36+.64*max(light,0.));
    float glint = pow(max(0.,dot(reflect(-sun,n),v)),48.);
    color += vec3(.88,.74,.50)*glint*(1.-land)*day*.45;
    float lights = smoothstep(.987,1.,core)*(.16+smoothstep(.62,.86,rough)*1.8);
    color += vec3(.95,.62,.20)*lights*(1.-day);
    vec3 air = n + vec3(sin(n.y*13.+rough)*.10,0.,drift);
    float cloud = smoothstep(.56,.82,field(air*.165+.32) + .22*(rough-.48));
    color = mix(color,vec3(.92,.89,.83)*(.14+.82*day),cloud*.52);
    color += vec3(.64,.54,.40)*pow(rim,3.2)*(.14+.24*day);
    gl_FragColor = vec4(color,1.);
    #include <colorspace_fragment>
  }`;

export function createOrbit(renderer, canvas, sim) {
  const scene = new THREE.Scene();
  const bgDark = new THREE.Color(0x11100e);
  const bgPaper = new THREE.Color(0xf3efe6);
  scene.background = bgDark.clone();
  const camera = new THREE.PerspectiveCamera(42,1,0.05,100);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.rotateSpeed = 0.62;
  controls.minDistance = 2.05;
  controls.maxDistance = 7;
  const rng = createRng(74283);
  const noise = noiseVolume(rng);
  const uniforms = {
    sites: { value:places }, noiseMap:{ value:noise },
    sun:{ value:new THREE.Vector3() }, drift:{ value:0 },
  };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1,96,64),
    new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader })));
  const graticuleMat = new THREE.LineBasicMaterial({ color: 0x5a5448, transparent: true, opacity: 0.16 });
  const graticule = new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(1.012, 18, 9)), graticuleMat);
  scene.add(graticule);
  const stars = new Float32Array(1800 * 3);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < stars.length; i += 3) {
    tmp.setFromSphericalCoords(25,Math.acos(rng.range(-1,1)),rng.range(0,2*Math.PI)).toArray(stars,i);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.BufferAttribute(stars,3));
  const starField = new THREE.Points(geo,new THREE.PointsMaterial({ size:.026, color:0xc8c0b0 }));
  scene.add(starField);
  const routes = new Map();
  const marker = new THREE.SphereGeometry(.01,8,6);
  const gold = new THREE.MeshBasicMaterial({ color:0xd99130 });
  const ink = new THREE.LineBasicMaterial({ color:0xe09a38, transparent:true, opacity:.72 });
  const sage = new THREE.MeshBasicMaterial({ color:0x6f8e5d });
  const sageLine = new THREE.LineBasicMaterial({ color:0x6f8e5d, transparent:true, opacity:.78 });
  for (const [i,a] of places.entries()) {
    const city = new THREE.Mesh(marker,gold);
    city.position.copy(a).multiplyScalar(1.008);
    scene.add(city);
    for (const [j,b] of places.entries()) {
      if (i===j) continue;
      const theta = a.angleTo(b);
      const points = Array.from({length:65},(_,k)=>{
        const t = k/64;
        return a.clone().multiplyScalar(Math.sin((1-t)*theta)).addScaledVector(b,Math.sin(t*theta))
          .normalize().multiplyScalar(1.009 + Math.sin(t*Math.PI)*theta*.092);
      });
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),ink);
      const dot = new THREE.Mesh(marker, gold);
      routes.set(i+'-'+j, { points, line, dot });
      scene.add(line,dot);
    }
  }
  let target = null;
  let distance = 3.35;
  controls.addEventListener('start', () => { target = null; });
  function focus(index, instant = false) {
    target = places[index].clone().multiplyScalar(distance);
    if (instant) camera.position.copy(target);
  }
  focus(sim.index,true);
  function draw(dt, pins, panel) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const isPaper = document.documentElement.getAttribute('data-theme') === 'paper';
    scene.background.copy(isPaper ? bgPaper : bgDark);
    starField.visible = !isPaper;
    graticuleMat.color.setHex(isPaper ? 0x6f685a : 0x5a5448);
    graticuleMat.opacity = isPaper ? 0.24 : 0.16;
    const narrow = w <= 760;
    const pane = panel.getBoundingClientRect();
    const viewW = w - (narrow ? 0 : pane.width);
    const viewH = h - (narrow ? pane.height : 0);
    distance = Math.min(7, Math.max(3.28, 1.2 * h / Math.max(1,Math.min(viewH,viewW)) / Math.tan(21*rad)));
    camera.setViewOffset(w,h,(w-viewW)/2,(h-viewH)/2,w,h);
    controls.update();
    if (target) {
      target.setLength(distance);
      camera.position.lerp(target,1-Math.exp(-dt*8));
      camera.position.setLength(Math.max(camera.position.length(),2.05));
      camera.lookAt(0,0,0);
    }
    const base = sim.cities[0].world;
    const longitude = places[0].clone().applyAxisAngle(new THREE.Vector3(0,1,0),
      (.25-base.dayProgress)*2*Math.PI);
    uniforms.sun.value.copy(longitude).setY(base.solarDeclination).normalize();
    uniforms.drift.value = sim.simTime * .00029;
    for (const edge of routes.values()) edge.line.visible = edge.dot.visible = false;
    for (const event of sim.events.slice(0,12)) {
      const span = event.kind === 'migration' ? 96 : 48;
      if (sim.tick-event.tick >= span) continue;
      const edge = routes.get(event.from+'-'+event.to);
      if (!edge) continue;
      const isMig = event.kind === 'migration';
      edge.line.material = isMig ? sageLine : ink;
      edge.dot.material = isMig ? sage : gold;
      edge.line.visible = edge.dot.visible = true;
      const at = (sim.tick-event.tick) / span * 64;
      const i = Math.floor(at);
      if (i >= 0 && i < 64) edge.dot.position.lerpVectors(edge.points[i],edge.points[i+1],at-i);
    }
    renderer.render(scene,camera);
    places.forEach((p,i) => {
      tmp.copy(p).multiplyScalar(1.015).project(camera);
      const x = (tmp.x+1)*w/2, y = (1-tmp.y)*h/2;
      pins[i].hidden = p.dot(camera.position) < 1.015 || x < 0 || x > viewW || y < 0 || y > viewH;
      pins[i].style.transform = 'translate('+Math.round(x)+'px,'+Math.round(y)+'px)';
    });
  }
  return { draw, focus, controls, dispose() {
    controls.dispose();
    const resources = new Set([noise, gold, ink, sage, sageLine]);
    scene.traverse(o => { if (o.geometry) resources.add(o.geometry); if (o.material) resources.add(o.material); });
    resources.forEach(r => r.dispose());
  }};
}

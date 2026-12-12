// Episode 2: Why Ooty's train has teeth. Abt rack railway: two staggered rack bars + a pair of pinions.
// Track-local frame: x = along the track (uphill), y = up from rail top, z = across. The track tilts 1 in 12.
// Everything moving is derived from the train position s(frame): wheels roll s/R, pinions roll s/rp.

const TAU = Math.PI * 2;
const clamp01 = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const CYAN = 0x3FE0FF;

const GRADE = Math.atan(1 / 12);      // ruling grade 1 in 12
const P = 0.12;                       // rack pitch (m)
const NT = 12;                        // pinion teeth
const RP = NT * P / TAU;              // pinion pitch radius
const YP = -0.02;                     // rack pitch line, relative to rail top
const R = 0.432;                      // driving wheel radius
const RC = 0.3;                       // coach wheel radius
const BAR_Z = 0.03;                   // the two rack bars sit at z = -0.03 (A) and +0.03 (B)
const X0 = -30, X1 = 60;              // track extent
const TERRAIN_AT = [3000, 0, 0];

import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const rbox = (w, h, d, r = 0.05) => new RoundedBoxGeometry(w, h, d, 3, r);

let S;

// ---------- geometry helpers ----------
function railShape(THREE) {
  const s = new THREE.Shape();
  const pts = [[-0.055, -0.12], [0.055, -0.12], [0.055, -0.11], [0.008, -0.1], [0.008, -0.035], [0.027, -0.03],
    [0.027, -0.004], [0.022, 0], [-0.022, 0], [-0.027, -0.004], [-0.027, -0.03], [-0.008, -0.035], [-0.008, -0.1],
    [-0.055, -0.11]];
  s.moveTo(...pts[0]);
  pts.slice(1).forEach(p => s.lineTo(...p));
  return s;
}

function rackShape(THREE, offset) {
  // Side profile of one rack bar, teeth up. Tooth centres at offset + k*P.
  const s = new THREE.Shape();
  const bottom = -0.12, root = YP - 0.03, tip = YP + 0.03;
  s.moveTo(X0, bottom);
  s.lineTo(X1, bottom);
  s.lineTo(X1, root);
  const k0 = Math.ceil((X1 - offset) / P) - 1, k1 = Math.floor((X0 - offset) / P) + 1;
  for (let k = k0; k >= k1; k--) {
    const c = offset + k * P;
    s.lineTo(c + 0.036, root);
    s.lineTo(c + 0.014, tip);
    s.lineTo(c - 0.014, tip);
    s.lineTo(c - 0.036, root);
  }
  s.lineTo(X0, root);
  return s;
}

function pinionShape(THREE) {
  const s = new THREE.Shape();
  const rr = RP - 0.032, rt = RP + 0.026, pa = TAU / NT;
  for (let j = 0; j < NT; j++) {
    const a = j * pa;
    const p = [[a - 0.5 * pa, rr], [a - 0.15, rr], [a - 0.05, rt], [a + 0.05, rt], [a + 0.15, rr]];
    p.forEach(([ang, r], i) => (j === 0 && i === 0 ? s.moveTo : s.lineTo).call(s, Math.cos(ang) * r, Math.sin(ang) * r));
  }
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.045, 0, TAU, true);
  s.holes.push(hole);
  return s;
}

function label(THREE, text, color, h = 0.5) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256;
  const g = cv.getContext('2d');
  g.font = '800 170px "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = 18;
  g.fillStyle = color;
  g.fillText(text, 512, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(h * 4, h, 1);
  sp.renderOrder = 10;
  return sp;
}

function noiseTexture(THREE, base, spread, n = 256) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const g = cv.getContext('2d');
  const img = g.createImageData(n, n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n * n; i++) {
    const v = base + (rnd() - 0.5) * spread;
    img.data.set([v, v * 0.97, v * 0.92, 255], i * 4);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}


// ---------- outdoor world (cartoon): painted sky, clouds, layered ridges, tea hedge rows, trees ----------
const hash = (i, j) => { const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}
const fbm = (x, z) => { let a = 0, amp = 0.5, f = 1; for (let o = 0; o < 5; o++) { a += amp * vnoise(x * f, z * f); f *= 2.03; amp *= 0.5; } return a; };
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Near ground (world). Track on a 10 m shelf cut into the hillside; hill rises behind it (-z), valley falls in front (+z).
// The shelf lets cameras stand low on the hill side and see train, valley, ridges and sky in one frame.
function groundH(x, z) {
  const bench = x * Math.tan(GRADE) - 0.5;
  const n = fbm(x * 0.012 + 10, z * 0.012) - 0.5;
  const up = Math.max(0, -z - 10), down = Math.max(0, z - 3);
  return bench + up * 0.55 + n * 22 * smooth(0, 40, up) - down * 0.42 + n * 14 * smooth(0, 40, down);
}

function toonRamp(THREE) {
  const t = new THREE.DataTexture(new Uint8Array([90, 160, 215, 255]), 4, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

function buildWorld(THREE, scene, renderer, mergeGeometries) {
  const w = {};
  const ramp = toonRamp(THREE);
  const toon = (color, extra = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...extra });
  w.ramp = ramp; w.toon = toon;
  w.sunDir = new THREE.Vector3(0.75, 0.62, 0.22).normalize();

  // Painted sky dome
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: w.sunDir } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 sun; varying vec3 d;
      void main(){
        float h = clamp(d.y, 0., 1.);
        vec3 c = mix(vec3(.97,.90,.78), vec3(.62,.82,.95), smoothstep(0., .18, h));
        c = mix(c, vec3(.30,.56,.88), smoothstep(.18, .75, h));
        float s = max(dot(d, sun), 0.);
        c += vec3(1.,.85,.6) * (pow(s, 400.) * 2. + pow(s, 12.) * .18);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  w.sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 48, 24), skyMat);
  w.sky.renderOrder = -1;
  scene.add(w.sky);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
  w.env = new THREE.PMREMGenerator(renderer).fromScene(envScene).texture;
  w.fogOut = new THREE.Fog(0xd6e6ee, 90, 1100);
  // Near hillside (ground, tea, trees). It tilts with the track in the slope demo (pivot = track origin);
  // the far ridges, clouds and sky stay level so the horizon never tilts.
  w.near = new THREE.Group();
  scene.add(w.near);

  // Near terrain with banded cartoon colours
  const g = new THREE.PlaneGeometry(700, 600, 240, 200).rotateX(-Math.PI / 2).translate(60, 0, 40);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundH(pos.getX(i), pos.getZ(i)));
  g.computeVertexNormals();
  const c = new THREE.Color();
  const grass = new THREE.Color(0x6fae3f), grass2 = new THREE.Color(0x4f8f34), earth = new THREE.Color(0x9c7550);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    c.copy(grass).lerp(grass2, smooth(0.4, 0.62, fbm(x * 0.02, z * 0.02)));
    c.lerp(earth, 1 - smooth(2.8, 5, Math.abs(z)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  w.terrain = new THREE.Mesh(g, toon(0xffffff, { vertexColors: true }));
  w.terrain.receiveShadow = true;
  w.near.add(w.terrain);

  // Layered mountain ridges, greener near, bluer far (painted haze). Both sides of the line.
  w.ridges = [];
  const layers = [
    // valley side: kept low so the layered ridges stand against open sky (never a green wall)
    { z: 260, base: -60, amp: 60, col: 0x4f8a55 }, { z: 420, base: -50, amp: 110, col: 0x6d9a86 },
    { z: 620, base: -40, amp: 170, col: 0x8fb0b2 }, { z: 880, base: -30, amp: 240, col: 0xb3c9d3 },
    { z: -230, base: 30, amp: 120, col: 0x3c7a42 }, { z: -380, base: 40, amp: 190, col: 0x5d8f74 },
    { z: -600, base: 50, amp: 260, col: 0x86aaa8 },
  ];
  layers.forEach((L, li) => {
    const segs = 260, span = 4200, verts = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const x = -span / 2 + 60 + (i / segs) * span;
      const n = fbm(x * 0.0022 + li * 7.3, li * 3.1);
      const crest = L.base + L.amp * (0.35 + n) + 18 * vnoise(x * 0.02, li);
      const depth = 120 + L.amp * 0.6;
      verts.push(x, L.base - 200, L.z - Math.sign(L.z) * depth, x, crest, L.z, x, L.base - 200, L.z + Math.sign(L.z) * depth);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 3;
      idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    rg.setIndex(idx);
    rg.computeVertexNormals();
    const m = new THREE.Mesh(rg, toon(L.col, { fog: false, side: THREE.DoubleSide }));
    w.ridges.push(m);
    scene.add(m);
  });

  // Tea gardens: rounded hedge rows following the contour, cut by narrow paths
  const teaGeos = [];
  for (let r = -26; r < 46; r++) {
    if (r < 0 && r > -1) continue;
    const z0 = r >= 0 ? -11 - r * 1.35 : 5.6 + (-r - 1) * 1.35;   // hill-side rows start beyond the shelf
    let x = -70 + hash(r, 1) * 6;
    while (x < 110) {
      const len = 7 + hash(r, x) * 16;
      if (fbm(x * 0.03, z0 * 0.03) > 0.33) {
        const pts = [];
        for (let k = 0; k <= 24; k++) {
          const xx = x + (k / 24) * len, zz = z0 + Math.sin(xx * 0.06 + r) * 0.9;
          pts.push(new THREE.Vector3(xx, groundH(xx, zz) + 0.22, zz));
        }
        const tg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.5, 7, false);
        tg.scale(1, 1, 1);
        const shade = 0.85 + hash(r, x * 3) * 0.3;
        const cc = new Float32Array(tg.attributes.position.count * 3);
        const base = new THREE.Color(0x3f8f2e).multiplyScalar(shade);
        for (let i = 0; i < tg.attributes.position.count; i++) cc.set([base.r, base.g, base.b], i * 3);
        tg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
        teaGeos.push(tg);
      }
      x += len + 0.9;
    }
  }
  w.tea = new THREE.Mesh(mergeGeometries(teaGeos), toon(0xffffff, { vertexColors: true }));
  w.tea.castShadow = w.tea.receiveShadow = true;
  w.near.add(w.tea);

  // Cartoon trees: tall silver oaks (stacked cones) and round shade trees
  const pts = [];
  for (let i = 0; i < 8000 && pts.length < 1400; i++) {
    const x = -230 + hash(i, 1.7) * 560, z = -260 + hash(i, 4.3) * 480;
    const dz = Math.abs(z);
    if (z > -14 && z < 7) continue;               // keep the shelf and the camera spots clear of trees
    if (fbm(x * 0.025, z * 0.025) < (dz < 70 ? 0.62 : 0.45)) continue;
    pts.push([x, z, 0.8 + hash(i, 9.1) * 0.7, hash(i, 3.3) < 0.6]);
  }
  const trunk = new THREE.CylinderGeometry(0.15, 0.25, 1, 6).translate(0, 0.5, 0);
  const cone = mergeGeometries([0, 1, 2].map(k => new THREE.ConeGeometry(1.6 - k * 0.35, 2.4, 7).translate(0, k * 1.4, 0)));
  const ball = new THREE.IcosahedronGeometry(1.7, 1);
  const pines = pts.filter(p => p[3]), rounds = pts.filter(p => !p[3]);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p3 = new THREE.Vector3();
  w.trunks = new THREE.InstancedMesh(trunk, toon(0x7a5a3e), pts.length);
  w.pines = new THREE.InstancedMesh(cone, toon(0xffffff), pines.length);
  w.rounds = new THREE.InstancedMesh(ball, toon(0xffffff, { flatShading: true }), rounds.length);
  pts.forEach(([x, z, k], i) => { m4.compose(p3.set(x, groundH(x, z) - 0.2, z), q, sc.set(k, 4 * k, k)); w.trunks.setMatrixAt(i, m4); });
  pines.forEach(([x, z, k], i) => {
    m4.compose(p3.set(x, groundH(x, z) + 4 * k, z), q, sc.set(k, k * 1.2, k)); w.pines.setMatrixAt(i, m4);
    w.pines.setColorAt(i, c.setHSL(0.33 + hash(i, 5) * 0.05, 0.45, 0.22 + hash(i, 6) * 0.08));
  });
  rounds.forEach(([x, z, k], i) => {
    m4.compose(p3.set(x, groundH(x, z) + 4.6 * k, z), q, sc.set(k * 1.1, k, k * 1.1)); w.rounds.setMatrixAt(i, m4);
    w.rounds.setColorAt(i, c.setHSL(0.26 + hash(i, 8) * 0.06, 0.5, 0.3 + hash(i, 2) * 0.08));
  });
  for (const m of [w.trunks, w.pines, w.rounds]) { m.castShadow = true; m.receiveShadow = true; w.near.add(m); }

  // Clouds: puffy clusters
  w.clouds = new THREE.Group();
  const cloudMat = toon(0xffffff, { fog: false, emissive: 0x8899aa, emissiveIntensity: 0.25 });
  for (let k = 0; k < 14; k++) {
    const cg = new THREE.Group();
    for (let j = 0; j < 6; j++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), cloudMat);
      b.position.set((j - 2.5) * 14 + hash(k, j) * 8, hash(j, k) * 8, hash(k + 1, j) * 10);
      b.scale.setScalar(12 + hash(k, j + 3) * 10);
      cg.add(b);
    }
    const a = hash(k, 0.5) * TAU, r = 900 + hash(k, 1.5) * 900;
    cg.position.set(Math.cos(a) * r, 260 + hash(k, 2.5) * 220, Math.sin(a) * r);
    cg.scale.y = 0.55;
    w.clouds.add(cg);
  }
  scene.add(w.clouds);

  return w;
}


// Callout: a label pill + leader line + dot, drawn on top. Parent it to the part it names.
function callout(THREE, text, h = 0.024, color = '#ffffff', align = 'left') {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = '700 64px "Helvetica Neue", Arial, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 64;
  cv.width = w; cv.height = 104;
  g.font = font;
  g.fillStyle = 'rgba(7,9,12,0.85)';
  g.beginPath(); g.roundRect(3, 3, w - 6, 98, 26); g.fill();
  g.strokeStyle = '#3FE0FF'; g.lineWidth = 5; g.stroke();
  g.fillStyle = color; g.textBaseline = 'middle';
  g.fillText(text, 32, 55);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Constant on-screen size: h is a fraction of the view (about 2*tan(fov/2) per screen height).
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
  sprite.scale.set(h * w / 104, h, 1);
  sprite.renderOrder = 22;
  sprite.center.set(align === 'left' ? 0 : 1, 0.5);
  const lg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
  const line = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: CYAN, depthTest: false, transparent: true }));
  line.renderOrder = 21;
  const dc = document.createElement('canvas'); dc.width = dc.height = 64;
  const dg = dc.getContext('2d'); dg.fillStyle = '#3FE0FF'; dg.beginPath(); dg.arc(32, 32, 28, 0, TAU); dg.fill();
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(dc), depthTest: false, transparent: true, sizeAttenuation: false }));
  dot.scale.setScalar(h * 0.35);
  dot.renderOrder = 21;
  const group = new THREE.Group();
  group.add(line, dot, sprite);
  group.visible = false;
  return {
    group,
    place(a, o) {
      dot.position.set(...a);
      sprite.position.set(a[0] + o[0], a[1] + o[1], a[2] + o[2]);
      lg.attributes.position.array.set([...a, a[0] + o[0], a[1] + o[1], a[2] + o[2]]);
      lg.attributes.position.needsUpdate = true;
      return this;
    },
    show(k) {
      group.visible = k > 0.001;
      sprite.material.opacity = line.material.opacity = dot.material.opacity = k;
    },
  };
}

// ---------- build ----------
export function build({ THREE, scene, spec, renderer, camera }) {
  camera.far = 9000; camera.near = 0.05; camera.updateProjectionMatrix();
  const W = buildWorld(THREE, scene, renderer, mergeGeometries);
  const M = {
    steel: new THREE.MeshPhysicalMaterial({ color: 0x9ea4ac, metalness: 1, roughness: 0.3 }),
    rail: new THREE.MeshPhysicalMaterial({ color: 0x8a8f96, metalness: 0.9, roughness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.55, metalness: 0.4 }),
    blue: new THREE.MeshPhysicalMaterial({ color: 0x2b58a6, metalness: 0.25, roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.2 }),
    red: new THREE.MeshPhysicalMaterial({ color: 0x9b1b1f, metalness: 0.2, roughness: 0.4, clearcoat: 0.5 }),
    cream: new THREE.MeshPhysicalMaterial({ color: 0xe3d8bb, metalness: 0.1, roughness: 0.45, clearcoat: 0.4 }),
    brass: new THREE.MeshPhysicalMaterial({ color: 0xb08d3a, metalness: 1, roughness: 0.28 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0a0f14, metalness: 0, roughness: 0.05, clearcoat: 1 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x3b2b1f, roughness: 0.85 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xffe2a8, emissive: 0xffd28a, emissiveIntensity: 3 }),
    cyan: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 2 }),
    pinion: new THREE.MeshStandardMaterial({ color: 0x9ea4ac, metalness: 0.7, roughness: 0.5, emissive: CYAN, emissiveIntensity: 0 }),   // matte: no white flashes on tooth edges
  };
  M.blue = W.toon(0x2f64c8); M.red = W.toon(0xc0302f); M.cream = W.toon(0xf1e6c8); M.dark = W.toon(0x474c56);   // dark grey, never black: it must read in shade
  M.wood = W.toon(0x6b4a32);
  M.barA = M.steel.clone(); M.barA.roughness = 0.55; M.barA.metalness = 0.8;   // matte enough that small teeth never sparkle
  M.barA.emissive = new THREE.Color(CYAN); M.barA.emissiveIntensity = 0;
  M.barB = M.barA.clone();
  M.ballast = new THREE.MeshStandardMaterial({ map: noiseTexture(THREE, 70, 70), roughness: 1 });
  M.ballast.map.repeat.set(60, 2);

  const add = (parent, geo, mat, x = 0, y = 0, z = 0, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cylX = (r, l, seg = 48) => new THREE.CylinderGeometry(r, r, l, seg).rotateZ(Math.PI / 2);
  const cylY = (r, l, seg = 48) => new THREE.CylinderGeometry(r, r, l, seg);
  const cylZ = (r, l, seg = 48) => new THREE.CylinderGeometry(r, r, l, seg).rotateX(Math.PI / 2);

  // Lights
  const key = new THREE.DirectionalLight(0xfff1e4, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  Object.assign(key.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 });
  key.shadow.bias = -0.0002;
  key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0xbfe6ff, 3.5);
  const fill = new THREE.HemisphereLight(0x9cc4ff, 0x07090C, 0.4);
  scene.add(key, key.target, rim, rim.target, fill);

  // ---- Track (inside the tilted 'slope' group)
  const slope = new THREE.Group();
  slope.rotation.z = GRADE;
  scene.add(slope);
  const L = X1 - X0;
  const railGeo = new THREE.ExtrudeGeometry(railShape(THREE), { depth: L, bevelEnabled: false }).rotateY(Math.PI / 2);
  for (const z of [-0.5, 0.5]) add(slope, railGeo, M.rail, X0, 0, z);
  const rackA = new THREE.ExtrudeGeometry(rackShape(THREE, P / 2), { depth: 0.025, bevelEnabled: false });
  const rackB = new THREE.ExtrudeGeometry(rackShape(THREE, 0), { depth: 0.025, bevelEnabled: false });
  add(slope, rackA, M.barA, 0, 0, -BAR_Z - 0.0125);
  add(slope, rackB, M.barB, 0, 0, BAR_Z - 0.0125);
  const rackMeshes = slope.children.slice(-2);
  const sleeperGeo = box(0.22, 0.12, 1.8);
  const chairGeo = box(0.16, 0.03, 0.12);
  for (let x = X0 + 0.3; x < X1; x += 0.6) {
    add(slope, sleeperGeo, M.wood, x, -0.18, 0, false);
    add(slope, chairGeo, M.steel, x, -0.105, 0, false);
  }
  add(slope, box(L, 0.25, 2.9), M.ballast, (X0 + X1) / 2, -0.36, 0, false);

  // ---- Locomotive (local x: chimney end uphill; it pushes the coach up the hill)
  const loco = new THREE.Group();
  slope.add(loco);
  const body = new THREE.Group();
  loco.add(body);
  add(body, rbox(6.6, 0.07, 2.3, 0.02), M.dark, 0, 1.05, 0);
  for (const z of [-0.38, 0.38]) add(body, box(6.2, 0.6, 0.05), M.red, 0, 0.62, z);          // red main frames
  for (const x of [-3.3, 3.3]) {
    add(body, box(0.15, 0.35, 2.28), M.red, x, 0.85, 0);
    for (const z of [-0.7, 0.7]) add(body, cylX(0.09, 0.3), M.steel, x + Math.sign(x) * 0.2, 0.85, z);
  }
  add(body, cylX(0.62, 3.4, 64), M.blue, 0.6, 1.75, 0);
  for (const x of [-0.6, 0.4, 1.4, 2.2]) add(body, new THREE.TorusGeometry(0.625, 0.018, 8, 64).rotateY(Math.PI / 2), M.brass, x, 1.75, 0);
  add(body, cylX(0.64, 0.7, 64), M.dark, 2.65, 1.75, 0);
  add(body, cylX(0.58, 0.04, 64), M.dark, 3.02, 1.75, 0);
  add(body, cylX(0.12, 0.1), M.steel, 3.06, 1.75, 0);
  add(body, cylX(0.13, 0.18), M.dark, 3.0, 2.48, 0);
  add(body, new THREE.CircleGeometry(0.1, 32).rotateY(Math.PI / 2), M.lamp, 3.095, 2.48, 0, false);
  add(body, new THREE.CylinderGeometry(0.15, 0.18, 0.6, 32), M.dark, 2.6, 2.62, 0);
  add(body, new THREE.TorusGeometry(0.16, 0.035, 10, 32).rotateX(Math.PI / 2), M.dark, 2.6, 2.92, 0);
  const dome = add(body, new THREE.SphereGeometry(0.3, 32, 16, 0, TAU, 0, Math.PI / 2), M.blue, 1.2, 2.3, 0);
  dome.scale.y = 0.8;
  add(body, cylY(0.05, 0.25), M.brass, 0.2, 2.45, 0);
  for (const z of [-0.85, 0.85]) {
    add(body, rbox(2.8, 0.9, 0.45, 0.07), M.blue, 0.9, 1.55, z);
    add(body, box(2.82, 0.04, 0.46), M.cream, 0.9, 1.88, z);
    add(body, cylX(0.2, 0.8), M.dark, 2.3, 0.75, z * 0.9);
    add(body, cylX(0.21, 0.04), M.steel, 2.72, 0.75, z * 0.9);
  }
  add(body, rbox(1.6, 1.9, 2.3, 0.08), M.blue, -1.6, 2.0, 0);
  add(body, rbox(1.95, 0.1, 2.55, 0.04), M.dark, -1.6, 3.0, 0);
  for (const z of [-1.17, 1.17]) add(body, box(0.6, 0.65, 0.01), M.glass, -1.5, 2.45, z);
  for (const z of [-0.6, 0.6]) add(body, new THREE.CircleGeometry(0.2, 32).rotateY(Math.PI / 2), M.glass, -0.795, 2.5, z);
  add(body, rbox(0.9, 1.1, 2.1, 0.07), M.blue, -2.85, 1.6, 0);
  add(body, box(0.92, 0.04, 2.12), M.cream, -2.85, 2.1, 0);
  add(body, box(1.1, 0.2, 0.5), M.steel, 0, 0.62, 0);                                             // rack engine housing over the pinions
  for (const z of [-0.66, 0.66]) add(body, cylX(0.015, 3.2, 8), M.steel, 0.7, 2.08, z);         // handrails
  add(body, cylY(0.03, 0.2, 12), M.brass, -0.7, 2.5, 0.25);                                         // whistle
  add(body, cylY(0.12, 0.2, 24), M.brass, 0.2, 2.42, 0);                                            // safety valve base
  for (const z of [-1.158, 1.158]) add(body, box(0.74, 0.8, 0.008), M.cream, -1.5, 2.45, z);
  for (const x of [-2.2, -1.0]) for (const z of [-1.0, 1.0]) add(body, cylY(0.02, 1.8, 8), M.dark, x + 0.02, 2.05, z * 1.16); // cab pillars            // rack engine housing over the pinions

  // Driving wheels: 4 axles, quartered cranks, coupling rods
  const wheelGeo = new THREE.LatheGeometry([[0.37, -0.05], [0.432, -0.05], [0.432, 0.04], [0.47, 0.045], [0.47, 0.06], [0.37, 0.06]]
    .reverse().map(([r, y]) => new THREE.Vector2(r, y)), 64).rotateX(Math.PI / 2);
  const wheels = [];
  const makeWheel = (parent, x, z, r, side) => {
    const w = new THREE.Group();
    w.position.set(x, r, z);
    const s = r / R;
    const tire = add(w, wheelGeo, M.steel);
    tire.scale.set(s, s, side);                                     // flange faces inwards
    for (let k = 0; k < 12; k++) {
      const sp = add(w, box(0.36 * s, 0.04, 0.04), M.red, 0, 0, side * 0.02);
      sp.rotation.z = k * TAU / 12;
      sp.geometry = sp.geometry.clone().translate(0.18 * s, 0, 0);
    }
    add(w, cylZ(0.09 * s, 0.16), M.steel, 0, 0, side * 0.05);
    parent.add(w);
    wheels.push({ w, r, side });
    return w;
  };
  const axleX = [-2.1, -1.1, 1.1, 2.1];
  const pins = [];
  for (const x of axleX) for (const side of [-1, 1]) {
    const w = makeWheel(loco, x, side * 0.5, R, side);
    const cw = add(w, new THREE.CylinderGeometry(0.33, 0.33, 0.05, 32, 1, false, 0, 1.5).rotateX(Math.PI / 2), M.dark, 0, 0, side * 0.06);
    cw.material = M.red;                          // counterweight painted like the wheel, not a black wedge
    cw.rotation.z = Math.PI / 2 + 0.75;
    pins.push(add(w, cylZ(0.04, 0.12), M.steel, 0.2, 0, side * 0.1));
  }
  const rods = [-1, 1].map(side => add(loco, box(4.4, 0.09, 0.05), M.steel, 0, R, side * 0.66));
  for (const x of axleX) add(loco, cylZ(0.06, 1.1), M.dark, x, R, 0);

  // Rack pinions: two, one per bar, offset by half a tooth like the bars
  const pinGeo = new THREE.ExtrudeGeometry(pinionShape(THREE), { depth: 0.03, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 1 });
  pinGeo.translate(0, 0, -0.015);
  const pinions = [-BAR_Z, BAR_Z].map(z => add(loco, pinGeo, M.pinion, 0, YP + RP, z));
  const cogAxle = add(loco, cylZ(0.04, 0.22), M.steel, 0, YP + RP, 0);   // shown only with its cog, never floating alone
  const contacts = [-BAR_Z, BAR_Z].map(z => {
    const m = add(loco, new THREE.SphereGeometry(0.03, 16, 12), new THREE.MeshBasicMaterial({ color: CYAN, transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false }), 0, YP, z + Math.sign(z) * 0.028, false);
    m.scale.set(1.6, 1, 1);
    return m;
  });

  // ---- Coach, uphill of the loco
  const coach = new THREE.Group();
  slope.add(coach);
  add(coach, rbox(7, 0.9, 2.3, 0.06), M.blue, 0, 1.35, 0);
  add(coach, rbox(7, 1.1, 2.3, 0.06), M.cream, 0, 2.35, 0);
  add(coach, rbox(7.1, 0.14, 2.45, 0.06), M.dark, 0, 2.96, 0);
  add(coach, box(6.6, 0.25, 1.6), M.dark, 0, 0.78, 0);
  for (const z of [-1.162, 1.162]) for (let i = 0; i < 8; i++) add(coach, box(0.55, 0.55, 0.01), M.glass, -3.06 + i * 0.875, 2.4, z);
  for (const x of [-3.62, 3.62]) add(coach, box(0.15, 0.3, 2.2), M.red, x, 0.9, 0);
  for (const bx of [-2.4, 2.4]) {
    add(coach, box(1.9, 0.15, 1.4), M.dark, bx, 0.55, 0);
    for (const dx of [-0.6, 0.6]) for (const side of [-1, 1]) makeWheel(coach, bx + dx, side * 0.5, RC, side);
  }


  // Coach brake cogs (one pair per coach, on the rack), balcony, brake wheel and brakesman
  M.brakeCog = M.pinion.clone();
  M.brakeCog.emissive = new THREE.Color(0xff5a2a);
  const coachPinions = [-BAR_Z, BAR_Z].map(z => add(coach, pinGeo, M.brakeCog, 0, YP + RP, z));
  for (const z of [-0.09, 0.09]) add(coach, box(0.08, 0.5, 0.02), M.steel, 0, 0.52, z);           // hangers from the frame
  add(coach, cylZ(0.035, 0.22), M.steel, 0, YP + RP, 0);                                               // cog axle
  add(coach, rbox(0.6, 0.06, 2.2, 0.02), M.dark, 3.8, 0.95, 0);
  for (const z of [-1.05, 1.05]) add(coach, cylY(0.02, 0.85, 8), M.steel, 4.05, 1.4, z);
  add(coach, cylZ(0.02, 2.1, 8), M.steel, 4.05, 1.8, 0);
  add(coach, cylY(0.035, 0.75, 12), M.dark, 3.95, 1.35, 0.55);
  const brakeWheel = new THREE.Group();
  brakeWheel.position.set(3.95, 1.74, 0.55);
  add(brakeWheel, new THREE.TorusGeometry(0.17, 0.022, 10, 40).rotateX(Math.PI / 2), M.red);
  for (const a of [0, Math.PI / 2]) { const sp = add(brakeWheel, box(0.34, 0.02, 0.025), M.dark); sp.rotation.y = a; }
  add(brakeWheel, cylY(0.02, 0.12, 8), M.red, 0.15, 0.06, 0);
  coach.add(brakeWheel);
  const man = new THREE.Group();
  man.position.set(3.72, 0.98, 0.18);
  const khaki = W.toon(0x9c8a5c), navy = W.toon(0x23304d), skin = W.toon(0xa8724e);
  for (const z of [-0.08, 0.08]) add(man, new THREE.CapsuleGeometry(0.07, 0.42, 6, 12), navy, 0, 0.3, z);
  add(man, new THREE.CapsuleGeometry(0.17, 0.32, 6, 16), khaki, 0, 0.8, 0);
  add(man, new THREE.SphereGeometry(0.12, 20, 14), skin, 0, 1.2, 0);
  add(man, cylY(0.125, 0.07, 20), navy, 0, 1.3, 0);
  add(man, cylY(0.15, 0.015, 20), navy, 0.04, 1.27, 0.02);
  const arms = [-0.19, 0.19].map(x => {
    const a = new THREE.Group();
    a.position.set(x * 0.6, 0.98, x);
    add(a, new THREE.CapsuleGeometry(0.05, 0.32, 6, 10).translate(0, -0.2, 0), khaki);
    man.add(a);
    return a;
  });
  coach.add(man);

  // Grip dots under the near-side wheels (lab shots)
  const gripMat = new THREE.MeshBasicMaterial({ color: 0x4dff88, transparent: true, depthTest: false });
  const gripDots = axleX.map(x => { const d = add(loco, new THREE.SphereGeometry(0.06, 16, 10), gripMat, x, 0.005, 0.5, false); d.scale.set(1.8, 0.5, 1); d.renderOrder = 20; return d; });

  // Ride-height chart above the loco (shots 9 and 11): a thick ribbon on a dark card, so it reads as a graph
  const traceN = 400;
  const traceGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(traceN * 6), 3));
  const tIdx = [];
  for (let i = 0; i < traceN - 1; i++) tIdx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  traceGeo.setIndex(tIdx);
  const trace = new THREE.Group();
  const ribbon = new THREE.Mesh(traceGeo, new THREE.MeshBasicMaterial({ color: CYAN, depthTest: false, side: THREE.DoubleSide }));
  const card = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.2), new THREE.MeshBasicMaterial({ color: 0x07090C, transparent: true, opacity: 0.72, depthTest: false, side: THREE.DoubleSide }));
  card.position.set(0, 3.75, 0);
  card.renderOrder = 18; ribbon.renderOrder = 19;
  trace.add(card, ribbon);
  loco.add(trace);


  // Callouts
  const C = {
    grip: callout(THREE, 'Wheels grip the rail', 0.03), slip: callout(THREE, 'Slip!', 0.036, '#ff6b5e'),
    rack: callout(THREE, 'Toothed rack rail', 0.02), cog: callout(THREE, 'Cog wheel', 0.022),
    trace: callout(THREE, 'Ride height', 0.026), rowA: callout(THREE, 'Row A', 0.02),
    rowB: callout(THREE, 'Row B: ½ tooth ahead', 0.02), brake: callout(THREE, 'Brake cog', 0.028),
    man: callout(THREE, 'Brakesman', 0.028),
  };
  loco.add(C.grip.group, C.slip.group, C.rack.group, C.cog.group, C.trace.group, C.rowA.group, C.rowB.group);
  coach.add(C.brake.group, C.man.group);
  C.grip.place([1.1, 0.02, 0.55], [0.3, 1.5, 0.8]);
  C.slip.place([1.1, 0.02, 0.55], [0.3, 1.5, 0.8]);
  C.rack.place([-0.05, YP + 0.03, -BAR_Z], [-0.14, -0.09, 0.3]);
  C.cog.place([0.02, YP + RP + 0.12, -BAR_Z], [0.05, 0.05, -0.3]);
  C.trace.place([2.4, 3.6, 0], [0.6, 0.55, -0.2]);           // seen from the hill side: +x is screen-left
  C.rowA.place([-0.3, YP + 0.03, -BAR_Z], [-0.12, 0.1, -0.05]);
  C.rowB.place([-0.26, YP + 0.03, BAR_Z], [-0.1, 0.07, 0.22]);
  C.brake.place([0.05, YP + RP - 0.1, -BAR_Z], [0.15, -0.12, -0.45]);
  C.man.place([3.72, 1.95, 0.18], [0.35, -0.05, 0.5]);


  // Force arrows (lab physics shots): green grip forward, red gravity pull back along the slope
  const thickArrow = (parent, color, pos, back) => {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 12).rotateZ(Math.PI / 2).translate(0.5, 0, 0), mat);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.32, 16).rotateZ(-Math.PI / 2), mat);
    shaft.renderOrder = head.renderOrder = 20;
    g.add(shaft, head);
    g.position.set(...pos);
    if (back) g.rotation.y = Math.PI;
    g.userData.set = (len, op) => { shaft.scale.x = Math.max(len, 0.001); head.position.x = len + 0.12; mat.opacity = op; g.visible = op > 0.001; };
    g.userData.set(1, 0);
    parent.add(g);
    return g;
  };
  const gripArrow = thickArrow(loco, 0x4dff88, [0.2, 0.2, 1.0], false);
  const gravLoco = thickArrow(loco, 0xff5040, [-0.4, 3.7, 0], true);
  const gravCoach = thickArrow(coach, 0xff5040, [-2.0, 3.5, 0], true);
  Object.assign(C, {
    wheel: callout(THREE, 'Steel wheel', 0.028), rail: callout(THREE, 'Steel rail', 0.028, '#ffffff', 'right'),
    gripF: callout(THREE, 'Grip', 0.032, '#4dff88'), grav: callout(THREE, 'Gravity pulls back', 0.03, '#ff6b5e', 'right'),
  });
  loco.add(C.wheel.group, C.rail.group, C.gripF.group);
  coach.add(C.grav.group);
  C.wheel.place([1.1, 0.3, 0.56], [0.05, 0.16, 0.3]);
  C.rail.place([1.45, -0.015, 0.5], [0.0, -0.16, 0.32]);
  C.gripF.place([1.0, 0.2, 1.0], [0.3, 0.55, 0.4]);
  C.grav.place([-2.6, 3.5, 0], [1.6, 0.25, 0.5]);

  // Chimney smoke: cartoon puffs
  const puffs = [];
  const puffGeo = new THREE.IcosahedronGeometry(1, 2);
  for (let k = 0; k < 18; k++) {
    const pm = new THREE.Mesh(puffGeo, W.toon(0xf2f2f0, { transparent: true, depthWrite: false }));
    scene.add(pm);
    puffs.push(pm);
  }


  // ---- Gradient triangle (world space, level), shot 3
  const tri = new THREE.Group();
  scene.add(tri);
  const triMat = new THREE.MeshBasicMaterial({ color: CYAN });
  const run = add(tri, cylX(0.03, 1, 12), triMat, 0, 0, 0, false);
  const rise = add(tri, cylY(0.03, 1, 12), triMat, 0, 0, 0, false);
  const lab12 = label(THREE, '12', '#3FE0FF', 0.9), lab1 = label(THREE, '1', '#3FE0FF', 0.9);
  tri.add(lab12, lab1);

  // ---- Hill with the route, shot 8 (Kallar -> Coonoor)
  const hill = new THREE.Group();
  hill.position.set(...TERRAIN_AT);
  scene.add(hill);
  const hFn = (x, z) => 6.2 * Math.exp(-(x * x + z * z) / 42) + 0.25 * Math.sin(x * 0.9) * Math.cos(z * 0.7) + 0.15 * Math.sin(x * 2.1 + z * 1.3);
  const tg = new THREE.PlaneGeometry(26, 26, 180, 180).rotateX(-Math.PI / 2);
  const pos = tg.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, hFn(pos.getX(i), pos.getZ(i)));
  tg.computeVertexNormals();
  // Cartoon relief map: green hill with contour-band colours, standing in open grassland
  const hc = new Float32Array(pos.count * 3), hcol = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), band = Math.floor(y / 0.9) % 2;
    hcol.setHex(0x5f9e3a).lerp(new THREE.Color(0x3f7f30), band * 0.5).lerp(new THREE.Color(0x8a7a55), smooth(4.6, 6.2, y));
    hc.set([hcol.r, hcol.g, hcol.b], i * 3);
  }
  tg.setAttribute('color', new THREE.BufferAttribute(hc, 3));
  add(hill, tg, W.toon(0xffffff, { vertexColors: true }), 0, 0, 0, false).receiveShadow = true;
  add(hill, new THREE.CircleGeometry(900, 64).rotateX(-Math.PI / 2), W.toon(0x6fae3f), 0, -0.02, 0, false).receiveShadow = true;
  const routePts = [];
  for (let i = 0; i <= 120; i++) {
    const t = i / 120, a = 0.35 + t * 2.6 * Math.PI, r = lerp(5.2, 1.0, t);
    const x = Math.cos(a) * r + 0.35 * Math.sin(t * 40), z = Math.sin(a) * r + 0.35 * Math.cos(t * 40); // switchback wiggle
    routePts.push(new THREE.Vector3(x, hFn(x, z) + 0.08, z));
  }
  const route = new THREE.CatmullRomCurve3(routePts);
  const routeGeo = new THREE.TubeGeometry(route, 600, 0.07, 8);
  const routeMesh = add(hill, routeGeo, M.cyan, 0, 0, 0, false);
  const head = add(hill, new THREE.SphereGeometry(0.2, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, 0, 0, false);
  const labA = label(THREE, 'Kallar', '#ffffff', 0.9), labB = label(THREE, 'Coonoor', '#ffffff', 0.9);
  labA.position.copy(route.getPointAt(0)).add(new THREE.Vector3(-1.4, 1.0, 0.4));
  labB.position.copy(route.getPointAt(1)).add(new THREE.Vector3(0, 1.2, 0));
  hill.add(labA, labB);

  // ---- Train position per frame, integrated from per-shot speed
  const fps = spec.fps;
  const speed = n => ({ 2: 0.4, 4: 0.8, 5: 0.25, 6: 0, 7: 0.3, 8: 0.8, 9: 1.0, 10: 0.25, 11: 1.0, 12: -0.9, 13: -0.5, 14: 0 }[n] ?? 1.4);
  const last = spec.shots[spec.shots.length - 1];
  const total = last.start + last.frames;
  const sArr = new Float64Array(total + 1);
  sArr[0] = -8;
  for (let f = 1; f <= total; f++) {
    const sh = spec.shots.findLast(x => f - 1 >= x.start);
    sArr[f] = sArr[f - 1] + speed(sh.n) / fps;
  }

  slope.updateMatrixWorld(true);
  const hide = [body, coach, ...wheels.map(w => w.w), ...rods];
  S = { cogAxle, gripArrow, gravLoco, gravCoach, coachPinions, brakeWheel, arms, gripDots, gripMat, trace, traceGeo, traceN, C, body, puffs, fill, W, scene, THREE, M, hide, key, rim, slope, loco, coach, wheels, pins, rods, pinions, contacts, rackMeshes,
    tri, run, rise, lab12, lab1, hill, routeGeo, route, head, labA, labB, sArr };
}

// ---------- per-frame ----------
function aimLocal(camera, p, t, fov) {
  camera.position.copy(S.slope.localToWorld(new S.THREE.Vector3(...p)));
  // Keep the camera above the hillside (2.6 m off the shelf, 0.5 m beside the track for low close-ups), the (possibly tilted) hillside, so it never sits inside the ground or a hedge.
  const d = S.W.near.rotation.z, c = Math.cos(d), sn = Math.sin(d), cp = camera.position;
  const xl = cp.x * c + cp.y * sn, yl = -cp.x * sn + cp.y * c, need = groundH(xl, cp.z) + (Math.abs(cp.z) < 4 ? 0.5 : 2.6);
  if (yl < need) cp.y += (need - yl) / c;
  camera.lookAt(S.slope.localToWorld(new S.THREE.Vector3(...t)));
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
function aimWorld(camera, p, t, fov) {
  camera.position.set(...p);
  camera.lookAt(...t);
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
const cogAngle = (x, shift) => -(x - shift) / RP - Math.PI / 2;    // rolls on its bar: A gaps at k*P, B at (k+1/2)*P

// Cutaway for the rack close-ups: lift the body off and remove the loco wheels + rod on the camera's side,
// so nothing big passes between the camera and the rack. side = +1 (valley-side camera) or -1 (hill-side camera).
function cutaway(side) {
  S.body.visible = false;
  for (const { w, side: sd } of S.wheels) if (w.parent === S.loco && sd === side) w.visible = false;
  S.rods[side > 0 ? 1 : 0].visible = false;
}

function placeTrain(s, wheelAngleOverride) {
  S.loco.position.x = s;
  const cx = s + 3.45 + 0.3 + 3.6;
  S.coach.position.x = cx;
  for (const { w, r, side } of S.wheels) w.rotation.z = (wheelAngleOverride ?? -s / r) + (side < 0 ? Math.PI / 2 : 0);
  for (const [i, side] of [-1, 1].entries()) {
    const a = (wheelAngleOverride ?? -s / R) + (side < 0 ? Math.PI / 2 : 0);
    S.rods[i].position.set(Math.cos(a) * 0.2, R + Math.sin(a) * 0.2, side * 0.66);
  }
  S.pinions[0].rotation.z = cogAngle(s, 0);
  S.pinions[1].rotation.z = cogAngle(s, P / 2);
  S.coachPinions[0].rotation.z = cogAngle(cx, 0);
  S.coachPinions[1].rotation.z = cogAngle(cx, P / 2);
  const eA = Math.cos(Math.PI * s / P) ** 2;
  S.contacts[0].material.opacity = eA;
  S.contacts[1].material.opacity = 1 - eA;
  return cx;
}

const STEEP = 0.17;                 // demo tilt, exaggerated so the physics is visible (real 1 in 12 stated in shot 14)

// One world for every shot: the Nilgiri hillside. Sky, light and fog never change between shots.
function setLook(renderer, bloom) {
  const { THREE } = S;
  S.scene.fog = S.W.fogOut;
  S.scene.background = null;
  S.scene.environment = S.W.env;
  S.scene.environmentIntensity = 0.35;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.95;
  bloom.strength = 0.35;
  bloom.threshold = 2.5;
  S.key.intensity = 2.3;
  S.key.color.setHex(0xfff0d8);
  S.fill.intensity = 1.1;
  S.fill.color.setHex(0xcfe8ff);
  S.fill.groundColor.setHex(0x6a8a45);
  S.rim.intensity = 0.6;
}

// Sun shadow box follows the shot focus, snapped to whole shadow texels so shadow edges never crawl.
const _u = [], _v = [];
function placeSun(focus) {
  const { THREE } = S, sd = S.W.sunDir;
  if (!_u.length) {
    const u = new THREE.Vector3(0, 1, 0).cross(sd).normalize(), v = sd.clone().cross(u).normalize();
    _u.push(u); _v.push(v);
  }
  const u = _u[0], v = _v[0], cam = S.key.shadow.camera;
  const texel = (cam.right - cam.left) / S.key.shadow.mapSize.x;
  const f = new THREE.Vector3(...focus);
  const a = Math.round(f.dot(u) / texel) * texel, b = Math.round(f.dot(v) / texel) * texel, c = f.dot(sd);
  const snapped = u.clone().multiplyScalar(a).addScaledVector(v, b).addScaledVector(sd, c);
  S.key.target.position.copy(snapped);
  S.key.position.copy(snapped).addScaledVector(sd, 40);
  S.rim.position.set(focus[0] - 5, focus[1] + 5, focus[2] - 7);
  S.rim.target.position.set(...focus);
}

export function update({ camera, bloom, spec, renderer }, f, shot, lf) {
  const { THREE } = S;
  const n = shot.n;
  const e = ease(clamp01(lf / (shot.frames - 1)));
  const fps = spec.fps;
  const fi = Math.floor(f);
  let s = lerp(S.sArr[fi], S.sArr[Math.min(fi + 1, S.sArr.length - 1)], f - fi);
  let wheelOverride = null;

  // ---- reset
  S.hide.forEach(o => (o.visible = true));
  S.rackMeshes.forEach(m => { m.visible = true; m.position.y = 0; });
  S.pinions.forEach(m => { m.visible = true; m.scale.setScalar(1); });
  S.cogAxle.visible = true; S.cogAxle.scale.setScalar(1);
  S.C.cog.place([0.02, YP + RP + 0.12, -BAR_Z], [0.05, 0.05, -0.3]);
  S.contacts.forEach(m => (m.visible = false));
  S.gripDots.forEach(d => (d.visible = false));
  Object.values(S.C).forEach(c => c.show(0));
  [S.gripArrow, S.gravLoco, S.gravCoach].forEach(a => a.userData.set(1, 0));
  S.trace.visible = false;
  S.body.position.y = 0;
  S.M.barA.emissiveIntensity = S.M.barB.emissiveIntensity = 0;
  S.M.pinion.emissiveIntensity = 0;
  S.M.brakeCog.emissiveIntensity = 0;
  S.tri.visible = false;
  setLook(renderer, bloom);

  // ---- grade: real 1 in 12, except the demo (flat -> tilting -> steep). The near hillside tilts with the track.
  let grade = GRADE;
  if (n === 2 || n === 3) grade = 0;
  if (n === 4) grade = lerp(0, 0.09, ease(clamp01(lf / 50)));
  if (n === 5) grade = lerp(0.09, STEEP, ease(clamp01(lf / 50)));
  if (n === 6 || n === 8) grade = STEEP;
  S.slope.rotation.z = grade;
  S.slope.updateMatrixWorld(true);
  S.W.near.rotation.z = grade - GRADE;

  // ---- which rack parts exist yet
  if (n <= 6) { S.rackMeshes.forEach(m => (m.visible = false)); S.pinions.forEach(m => (m.visible = false)); S.cogAxle.visible = false; }
  if (n >= 7 && n <= 9) { S.rackMeshes[1].visible = false; S.pinions[1].visible = false; }

  // ---- slipping: wheels spin faster than the train moves, then it slides back
  // spin-up: extra wheel speed ramps linearly to 2.2 turns/s (shot 6's rate). Keep spin well under one spoke gap per frame,
  // or the spokes strobe.
  if (n === 5) wheelOverride = -s / R - 2.2 * TAU * Math.max(0, lf - 30) ** 2 / (2 * 45 * fps);
  if (n === 6) {
    const s0 = S.sArr[shot.start];
    s = s0 - 0.6 * Math.pow(Math.max(0, lf - 8) / fps, 1.6);
    wheelOverride = -s0 / R - 2.2 * TAU * lf / fps;
  }
  const cx = placeTrain(s, wheelOverride);

  // ---- chimney smoke, every shot (a steam loco always smokes)
  const t = f / fps, per = 0.16;
  S.puffs.forEach((pf, k) => {
    const birth = (Math.floor(t / per) - k) * per, age = t - birth;
    const bf = Math.max(0, birth * fps), bi = Math.floor(bf);
    const sb = lerp(S.sArr[bi], S.sArr[Math.min(bi + 1, S.sArr.length - 1)], bf - bi);
    const v = S.slope.localToWorld(new THREE.Vector3(sb + 2.6, 3.0, 0));
    pf.position.set(v.x - age * 0.7, v.y + age * 1.5 + age * age * 0.25, v.z + age * 0.35 + Math.sin(k * 1.7) * age * 0.3);
    pf.scale.setScalar(0.18 + age * 0.5);
    pf.material.opacity = 0.7 * clamp01(1 - age / 2.8) * clamp01(age / 0.08);
    pf.visible = n !== 14 && birth >= 0;
  });

  // ---- forces: grip is fixed, gravity's pull grows with the slope
  if (n >= 3 && n <= 6) {
    const gl = 0.3 + 16 * Math.sin(grade);
    S.gripArrow.userData.set(1.6, clamp01((lf - (n === 3 ? 12 : 0)) / 8));
    if (n >= 4) {
      S.gravLoco.userData.set(gl, clamp01(lf / 8));
      S.gravCoach.userData.set(gl * 1.1, clamp01(lf / 8));
      S.C.grav.show(n === 4 ? clamp01((lf - 20) / 8) : 1);
    }
    S.gripDots.forEach(d => (d.visible = true));
    S.gripMat.color.setHex(n === 6 || (n === 5 && lf > 50) ? 0xff5040 : 0x4dff88);
    S.C.gripF.show(n === 6 ? 0 : clamp01((lf - (n === 3 ? 18 : 0)) / 8));
    if (n === 6) S.C.slip.show(clamp01((lf - 6) / 6));
  }

  // ---- ride-height chart: one row jolts at every tooth, two staggered rows almost cancel it
  const bumpAmp = n === 9 ? 0.035 : n === 11 ? 0.002 : 0;
  const bump = x => bumpAmp * (0.5 - 0.5 * Math.cos(TAU * x / P));
  if (n === 9 || n === 11) {
    S.body.position.y = bump(s);
    S.trace.visible = true;
    const arr = S.traceGeo.attributes.position.array;
    for (let i = 0; i < S.traceN; i++) {
      const xl = -3.3 + 6.6 * i / (S.traceN - 1);
      const y = 3.6 + bump(s + xl) * 6;
      arr.set([xl, y - 0.035, 0, xl, y + 0.035, 0], i * 6);
    }
    S.traceGeo.attributes.position.needsUpdate = true;
    S.C.trace.show(clamp01((lf - 10) / 8));
  }

  const P0 = S.slope.localToWorld(new THREE.Vector3(s, 1.0, 0));
  let focus = [P0.x, P0.y, P0.z];
  // 3/4 view from the valley side: the whole loco + the front of the coach, hillside and ridges behind
  // Story cameras stand on the hill side and look down across the train to the valley and the far ridges.
  const threeQuarter = (k) => aimLocal(camera, mix([s + 9.5, 3.2, -11], [s + 8.5, 3.0, -10.5], k), [s + 1.5, 2.6, 1.5], 42);

  if (n === 1) {
    aimLocal(camera, mix([s - 17, 6.0, -9.5], [s - 12.5, 4.8, -7.2], e), [s + 2, 0.6, 3], 38);
  } else if (n === 2) {
    S.C.wheel.show(clamp01((lf - 10) / 8));
    S.C.rail.show(clamp01((lf - 24) / 8));
    aimLocal(camera, mix([s + 2.4, 0.95, 3.6], [s + 2.2, 0.85, 3.1], e), [s + 1.2, 0.3, 0.5], 30);
  } else if (n >= 3 && n <= 6) {
    threeQuarter(e);
  } else if (n === 7) {
    cutaway(1);
    const kr = ease(clamp01(lf / 22)), kc = ease(clamp01((lf - 20) / 18));
    S.rackMeshes[0].position.y = -0.3 * (1 - kr);
    S.pinions[0].scale.setScalar(Math.max(kc, 0.001));
    S.cogAxle.scale.setScalar(Math.max(kc, 0.001));
    S.C.cog.place([-0.2, YP + RP + 0.04, BAR_Z], [-0.14, -0.1, 0.1]);   // label left of the cog: inside the frame, below the caption
    S.C.rack.show(clamp01((lf - 16) / 8));
    S.C.cog.show(clamp01((lf - 38) / 8));
    aimLocal(camera, mix([s + 0.5, 0.5, 2.2], [s + 0.35, 0.42, 1.85], e), [s - 0.05, 0.16, 0], 34);
  } else if (n === 8) {
    cutaway(-1);                                  // same cutaway as shots 7 and 10: the cog must be seen when it is named
    S.C.cog.show(clamp01((lf - 8) / 8));
    aimLocal(camera, mix([s + 1.6, 1.0, -3.4], [s + 1.3, 0.85, -2.9], e), [s, 0.3, 0], 34);
  } else if (n === 9 || n === 11) {
    aimLocal(camera, mix([s + 2.5, 3.8, -13], [s + 2.2, 3.6, -12.2], e), [s + 0.6, 3.0, 0], 40);
  } else if (n === 10) {
    cutaway(1);
    const kr = ease(clamp01(lf / 22)), kc = ease(clamp01((lf - 18) / 18));
    S.rackMeshes[1].position.y = -0.3 * (1 - kr);
    S.pinions[1].scale.setScalar(Math.max(kc, 0.001));
    S.C.rowA.show(clamp01((lf - 6) / 8));
    S.C.rowB.show(clamp01((lf - 26) / 8));
    aimLocal(camera, mix([s + 0.1, 1.0, 1.75], [s, 0.85, 1.45], e), [s - 0.25, 0.08, 0], 34);
  } else if (n === 12) {
    S.M.brakeCog.emissiveIntensity = (0.35 + 0.25 * Math.sin(TAU * lf / 30)) * clamp01((lf - 10) / 10);
    S.C.brake.show(clamp01((lf - 16) / 8));
    aimLocal(camera, mix([cx + 1.6, 0.62, -2.4], [cx + 1.25, 0.56, -2.0], e), [cx, 0.3, 0], 36);
  } else if (n === 13) {
    S.M.brakeCog.emissiveIntensity = 0.4;
    S.brakeWheel.rotation.y = -t * 2.2;
    S.arms.forEach((a, i) => { a.rotation.x = -1.1 + 0.25 * Math.sin(t * 4.4 + i * Math.PI); });
    S.C.man.show(clamp01((lf - 12) / 8));
    aimLocal(camera, mix([cx + 6.4, 3.1, 3.8], [cx + 5.5, 2.8, 3.1], e), [cx + 3.7, 1.75, 0.4], 34);
  } else if (n === 14) {
    focus = TERRAIN_AT;
    const prog = clamp01((lf - 4) / 60);
    const count = S.routeGeo.index.count;
    S.routeGeo.setDrawRange(0, Math.floor(count * prog / 6) * 6);
    S.head.position.copy(S.route.getPointAt(Math.max(prog, 0.001)));
    S.labA.material.opacity = clamp01(lf / 8);
    S.labB.material.opacity = clamp01((lf - 58) / 8);
    const a = lerp(0.9, 1.5, e), r = lerp(17, 15, e);
    const [tx, , tz] = TERRAIN_AT;
    aimWorld(camera, [tx + Math.sin(a) * r, lerp(22, 19, e), tz + Math.cos(a) * r], [tx, 6.0, tz], 38);
  } else if (n === 15) {
    // gentle pull-back that lands on shot 1's opening frame, so the loop is seamless (no fast sweep past trees)
    aimLocal(camera, mix([s - 11, 4.6, -7.5], [s - 17, 6.0, -9.5], e), [s + 2, 0.6, 3], 38);
  }
  if (n !== 14) S.routeGeo.setDrawRange(0, Infinity);
  placeSun(focus);
}

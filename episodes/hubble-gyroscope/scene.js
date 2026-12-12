// Episode 1: Hubble's sense of balance. A two-gimbal gyroscope, then Hubble's six gyros.
// build() makes the scene once; update() sets everything from the frame number only.

const TAU = Math.PI * 2;
const clamp01 = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const CYAN = 0x3FE0FF;
const BANK_X = 40;          // Hubble's six-gyro bank sits away from the hero gyro
const LIT = 5;              // the one gyro that stays on in shot 7

let S; // scene objects

function rotorGeometry(THREE) {
  // Flywheel profile (radius, height): hub, thin web, heavy rim. Bottom to top so normals face out.
  const pts = [[0, .25], [.2, .25], [.24, .21], [.26, .07], [.82, .07], [.86, .19], [.9, .21], [1.06, .21],
    [1.1, .17], [1.1, -.17], [1.06, -.21], [.9, -.21], [.86, -.19], [.82, -.07], [.26, -.07], [.24, -.21],
    [.2, -.25], [0, -.25]].reverse().map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 160);
  g.rotateX(Math.PI / 2); // spin axis = Z
  return g;
}

function makeRotor(THREE, M, geo) {
  const rotor = new THREE.Group();
  const disc = new THREE.Mesh(geo, M.steel);
  disc.castShadow = true;
  rotor.add(disc);
  for (let k = 0; k < 6; k++) {              // lightening holes, both faces
    for (const side of [1, -1]) {
      const h = new THREE.Mesh(new THREE.CircleGeometry(0.13, 40), M.hole);
      const a = k * TAU / 6;
      h.position.set(Math.cos(a) * 0.55, Math.sin(a) * 0.55, side * 0.0712);
      if (side < 0) h.rotation.y = Math.PI;
      rotor.add(h);
    }
  }
  for (const side of [1, -1]) {              // cyan index mark on the rim so the spin reads
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.016, 8, 64, 0.7), M.cyan);
    m.position.z = side * 0.215;
    rotor.add(m);
  }
  rotor.userData.disc = disc;
  return rotor;
}

function floorMesh(THREE, size, color) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#7a7a7a'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({
    color, roughness: 0.5, metalness: 0.35, alphaMap: new THREE.CanvasTexture(cv), transparent: true,
  }));
  m.rotation.x = -Math.PI / 2;
  m.receiveShadow = true;
  return m;
}

export function build({ THREE, scene, spec }) {
  const M = {
    steel: new THREE.MeshPhysicalMaterial({ color: 0x9ea4ac, metalness: 1, roughness: 0.3, clearcoat: 0.3 }),
    alu: new THREE.MeshPhysicalMaterial({ color: 0x343b45, metalness: 0.9, roughness: 0.36 }),
    silver: new THREE.MeshPhysicalMaterial({ color: 0x7d858f, metalness: 0.95, roughness: 0.38 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x121417, roughness: 0.9 }),
    hole: new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.7 }),
    cyan: new THREE.MeshStandardMaterial({ color: CYAN, emissive: CYAN, emissiveIntensity: 1.8 }),
    xray: new THREE.MeshBasicMaterial({ color: CYAN, wireframe: true, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false }),
    glow: new THREE.MeshStandardMaterial({ color: 0x0b2a33, emissive: CYAN, emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.3 }),
  };
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const cylX = (r, l) => new THREE.CylinderGeometry(r, r, l, 48).rotateZ(Math.PI / 2);
  const cylY = (r, l) => new THREE.CylinderGeometry(r, r, l, 48);
  const cylZ = (r, l) => new THREE.CylinderGeometry(r, r, l, 48).rotateX(Math.PI / 2);

  // Lights: warm key with shadows, cool rim from behind, faint cool fill.
  const key = new THREE.DirectionalLight(0xfff1e4, 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 });
  key.shadow.bias = -0.0004;
  const rim = new THREE.DirectionalLight(0xbfe6ff, 4.5);
  const fill = new THREE.HemisphereLight(0x9cc4ff, 0x07090C, 0.35);
  scene.add(key, key.target, rim, rim.target, fill);

  // ---- Hero gyroscope: base (fork + foot) -> outer gimbal (pivots on X) -> inner gimbal (pivots on Y) -> rotor (spins on Z)
  const gyro = new THREE.Group();
  scene.add(gyro);
  const floor = floorMesh(THREE, 26, 0x0f1318);
  floor.position.y = -2.88;
  scene.add(floor);

  const base = new THREE.Group();
  gyro.add(base);
  const fork = new THREE.CatmullRomCurve3([[-1.95, 0], [-1.95, -1.15], [-1.5, -1.95], [0, -2.25], [1.5, -1.95], [1.95, -1.15], [1.95, 0]]
    .map(([x, y]) => new THREE.Vector3(x, y, 0)));
  add(base, new THREE.TubeGeometry(fork, 160, 0.08, 24), M.alu);
  for (const s of [1, -1]) add(base, cylX(0.14, 0.18), M.alu, s * 1.97, 0, 0);
  add(base, cylY(0.1, 0.5), M.steel, 0, -2.45, 0);
  const footPts = [[0, -2.7], [0.95, -2.7], [1.0, -2.74], [1.0, -2.82], [0.96, -2.86], [0, -2.86]]
    .reverse().map(([x, y]) => new THREE.Vector2(x, y));
  add(base, new THREE.LatheGeometry(footPts, 96), M.alu);
  add(base, new THREE.CylinderGeometry(0.98, 0.98, 0.02, 96), M.rubber, 0, -2.87, 0);

  const outer = new THREE.Group();
  gyro.add(outer);
  add(outer, new THREE.TorusGeometry(1.7, 0.075, 24, 200), M.alu);
  for (const s of [1, -1]) {
    add(outer, cylX(0.05, 0.3), M.steel, s * 1.83, 0, 0);          // pivot pins to the fork
    add(outer, cylX(0.12, 0.16), M.alu, s * 1.7, 0, 0);
    add(outer, cylY(0.045, 0.32), M.steel, 0, s * 1.55, 0);        // pins to the inner gimbal
    add(outer, cylY(0.12, 0.16), M.alu, 0, s * 1.7, 0);
  }

  const inner = new THREE.Group();
  gyro.add(inner);
  add(inner, new THREE.TorusGeometry(1.4, 0.065, 24, 200).rotateY(Math.PI / 2), M.alu);
  for (const s of [1, -1]) {
    add(inner, cylZ(0.13, 0.18), M.alu, 0, 0, s * 1.4);            // rotor bearings
    add(inner, new THREE.TorusGeometry(0.13, 0.012, 8, 48), M.cyan, 0, 0, s * 1.49);
    add(inner, cylY(0.11, 0.14), M.alu, 0, s * 1.4, 0);
  }
  add(inner, cylZ(0.06, 2.8), M.steel);                            // axle
  const rotor = makeRotor(THREE, M, rotorGeometry(THREE));
  inner.add(rotor);

  // Speed streaks for the 19,200 rpm shot
  const streaks = new THREE.Group();
  const streakMat = new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false });
  [1.2, 1.27, 1.17].forEach((r, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 6, 96, 1.5 - i * 0.3), streakMat);
    m.rotation.z = i * TAU / 3;
    m.position.z = 0.24;
    streaks.add(m);
  });
  inner.add(streaks);

  // Spin axis guide for the "resists tilting" shot
  const axisLine = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 7.5, 8).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: CYAN, transparent: true, opacity: 0.9 }));
  inner.add(axisLine);

  // X-ray shell
  const shell = new THREE.Mesh(new THREE.SphereGeometry(2.25, 96, 64), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { k: { value: 1 } },
    vertexShader: `varying vec3 n; varying vec3 v;
      void main(){ vec4 p = modelViewMatrix * vec4(position,1.); n = normalize(normalMatrix*normal); v = normalize(-p.xyz); gl_Position = projectionMatrix*p; }`,
    fragmentShader: `uniform float k; varying vec3 n; varying vec3 v;
      void main(){ float f = pow(1. - abs(dot(n, v)), 2.6); gl_FragColor = vec4(vec3(.25,.88,1.)*f*1.3*k, f*k); }`,
  }));
  gyro.add(shell);

  const frameMeshes = [];
  for (const g of [base, outer, inner]) g.traverse(o => {
    if (o.isMesh && o.material !== M.cyan && o.parent !== rotor && o.parent !== streaks && o !== axisLine) {
      o.userData.mat = o.material; frameMeshes.push(o);
    }
  });

  // ---- Hubble's six gyroscopes: a 2 x 3 bank of sealed cans, each with a small spinning rotor on top
  const bank = new THREE.Group();
  bank.position.x = BANK_X;
  scene.add(bank);
  const floor2 = floorMesh(THREE, 18, 0x0f1318);
  floor2.position.y = -0.66;
  bank.add(floor2);
  add(bank, new THREE.BoxGeometry(3.3, 0.18, 5.1), M.alu, 0, -0.55, 0);
  const miniGeo = rotorGeometry(THREE);
  const units = [];
  let i = 0;
  for (const z of [-1.65, 0, 1.65]) for (const x of [-0.8, 0.8]) {
    const u = new THREE.Group();
    u.position.set(x, 0, z);
    bank.add(u);
    add(u, cylY(0.55, 0.9), M.silver);
    add(u, new THREE.TorusGeometry(0.55, 0.035, 12, 96).rotateX(Math.PI / 2), M.alu, 0, 0.45, 0);
    add(u, cylY(0.47, 0.02), M.hole, 0, 0.455, 0);
    const ringMat = M.cyan.clone();
    add(u, new THREE.TorusGeometry(0.5, 0.02, 8, 96).rotateX(Math.PI / 2), ringMat, 0, 0.47, 0);
    for (let b = 0; b < 4; b++) {                                   // mounting bolts
      const a = b * TAU / 4 + TAU / 8;
      add(u, cylY(0.045, 0.06), M.steel, Math.cos(a) * 0.7, -0.43, Math.sin(a) * 0.7);
    }
    const holder = new THREE.Group();
    holder.position.y = 0.57;
    holder.rotation.x = -Math.PI / 2;
    holder.scale.setScalar(0.36);
    const mini = makeRotor(THREE, M, miniGeo);
    holder.add(mini);
    u.add(holder);
    units.push({ ringMat, mini, order: [0, 3, 1, 4, 2][i] ?? 0, idx: i });
    i++;
  }

  // Rotor angle per frame, integrated so speed changes never jump.
  const rate = (n, lf) => ({
    1: 0.45, 2: 0.7, 3: lerp(0.7, 3.2, clamp01(lf / 18)), 4: lerp(3.2, 1.0, clamp01(lf / 15)),
    8: lerp(1.0, 0.45, clamp01(lf / 40)),
  }[n] ?? 1.0);
  const fps = spec.fps;
  const lastShot = spec.shots[spec.shots.length - 1];
  const total = lastShot.start + lastShot.frames;
  const spin = new Float64Array(total + 1);
  for (let f = 1; f <= total; f++) {
    const s = spec.shots.findLast(x => f - 1 >= x.start);
    spin[f] = spin[f - 1] + rate(s.n, f - 1 - s.start) * TAU / fps;
  }

  S = { M, key, rim, gyro, base, outer, inner, rotor, streaks, streakMat, axisLine, shell, frameMeshes, floor, bank, units, spin };
}

function setXray(on) {
  for (const m of S.frameMeshes) { m.material = on ? S.M.xray : m.userData.mat; m.castShadow = !on; }
  S.rotor.userData.disc.material = on ? S.M.glow : S.M.steel;
  S.shell.visible = on;
  S.floor.visible = !on;
}

function aim(camera, pos, target, fov) {
  camera.position.set(...pos);
  camera.lookAt(...target);
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const orbit = (a, r, y, c = [0, 0, 0]) => [c[0] + Math.sin(a) * r, y, c[2] + Math.cos(a) * r];

export function update({ camera, bloom, spec }, f, shot, lf) {
  const n = shot.n;
  const u = clamp01(lf / (shot.frames - 1));
  const e = ease(u);
  const fps = spec.fps;

  // Defaults, reset every frame
  setXray(false);
  S.key.intensity = 2.4;
  S.streakMat.opacity = 0;
  S.axisLine.visible = false;
  S.base.rotation.set(0, 0, 0);
  S.outer.rotation.set(0, 0, 0);
  bloom.strength = 0.35;
  let focus = [0, 0, 0];

  S.rotor.rotation.z = S.spin[f];
  S.streaks.rotation.z = S.spin[f] * 0.97;

  if (n === 1) {
    aim(camera, mix([2.0, -0.6, 17], [1.2, -0.25, 11.5], e), [0, 0.5, 0], 38);
  } else if (n === 2) {
    const a = lerp(0.45, 1.05, e);
    aim(camera, orbit(a, 5.2, lerp(0.95, 0.45, e)), [0, 0, 0], 30);
  } else if (n === 3) {
    S.streakMat.opacity = 0.85 * clamp01((lf - 8) / 12);
    bloom.strength = 0.5;
    aim(camera, mix([-1.8, 0.9, 6.6], [-1.3, 0.6, 5.2], e), [0, 0, 0], 34);
  } else if (n === 4) {
    const k = clamp01(lf / 10);
    const pitch = 0.42 * Math.sin(TAU * lf / 50) * k;
    const yaw = 0.55 * Math.sin(TAU * lf / 70) * k;
    S.base.rotation.set(pitch, yaw, 0, 'YXZ');   // the stand rocks and turns...
    S.outer.rotation.set(0, yaw, 0);              // ...the outer gimbal follows only the turn...
    S.axisLine.visible = true;                    // ...and the rotor axis holds still.
    aim(camera, mix([4.6, 1.6, 13], [2.6, 1.2, 13.6], e), [0, 0.4, 0], 38);
  } else if (n === 5) {
    setXray(true);
    S.shell.material.uniforms.k.value = clamp01(lf / 10);
    bloom.strength = 0.6;
    aim(camera, mix([3.4, 4.4, 8.2], [4.3, 1.3, 7.3], e), [0, 0, 0], 34);
  } else if (n === 6 || n === 7) {
    focus = [BANK_X, 0, 0];
    S.key.intensity = n === 7 ? lerp(1.4, 0.7, e) : 1.4;
    const t = f / fps;
    for (const unit of S.units) {
      let k = 0;                                   // 0 = on, 1 = dark
      if (n === 7 && unit.idx !== LIT) k = ease(clamp01((lf - 12 - unit.order * 6) / 10));
      const boost = n === 7 && unit.idx === LIT ? lerp(1.8, 3.2, clamp01((lf - 30) / 20)) : 1.8;
      unit.ringMat.emissiveIntensity = lerp(boost, 0, k);
      unit.ringMat.color.setHex(k > 0.5 ? 0x1b2026 : 0x3FE0FF);
      // Spin slows to a stop once a unit goes dark.
      const td = n === 7 && unit.idx !== LIT ? (shot.start + 12 + unit.order * 6) / fps : Infinity;
      const tEff = t < td ? t : td + (1 - Math.exp(-(t - td) * 3)) / 3;
      unit.mini.rotation.z = tEff * 1.5 * TAU + unit.idx;
    }
    if (n === 6) {
      aim(camera, mix([BANK_X + 0.4, 1.0, 9.8], [BANK_X + 0.2, 9.6, 3.3], e), [BANK_X, mix([0.1], [-0.2], e)[0], 0], 36);
    } else {
      const lit = S.units[LIT].mini.parent.parent.position;
      const L = [BANK_X + lit.x, 0.45, lit.z];
      aim(camera, mix([BANK_X + 0.2, 9.6, 3.3], [L[0] + 0.6, 7.4, L[2] + 4.6], e),
        mix([BANK_X, -0.2, 0], L, e), 34);
    }
  } else if (n === 8) {
    const a0 = Math.atan2(2.0, 17), r0 = Math.hypot(2.0, 17);   // ends on shot 1's first frame so it loops
    aim(camera, orbit(lerp(a0 - 0.8, a0, e), lerp(13, r0, e), lerp(1.6, -0.6, e)), [0, 0.5, 0], 38);
  }

  // Lights follow whichever object is on screen
  S.key.position.set(focus[0] + 5, 8, focus[2] + 6);
  S.key.target.position.set(...focus);
  S.rim.position.set(focus[0] - 4, 5, focus[2] - 7);
  S.rim.target.position.set(...focus);
}

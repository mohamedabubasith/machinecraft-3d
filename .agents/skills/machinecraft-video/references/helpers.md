# Reusable helpers (copied from episodes/ooty-rack-railway/scene.js)

Copy these into a new episode's scene.js and adapt. They are the fixes for labels, cutaways, black frames and shadow crawl.

## callout(): label pill + leader line + dot, constant on-screen size, drawn on top
```js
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
```

## aimLocal(): camera in the object's local frame, clamped above the ground (never inside a hill)

`S.slope` is the tilted track group, `S.W.near` the near-ground group, `groundH(x, z)` the terrain height function.
```js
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
```

## cutaway(): hide the body shell and the near-side parts for close-ups of inner parts
```js
// Cutaway for the rack close-ups: lift the body off and remove the loco wheels + rod on the camera's side,
// so nothing big passes between the camera and the rack. side = +1 (valley-side camera) or -1 (hill-side camera).
function cutaway(side) {
  S.body.visible = false;
  for (const { w, side: sd } of S.wheels) if (w.parent === S.loco && sd === side) w.visible = false;
  S.rods[side > 0 ? 1 : 0].visible = false;
}

```

## setLook() + placeSun(): one look for every shot in a world; shadow box snapped to whole texels (no crawl)
```js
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

```

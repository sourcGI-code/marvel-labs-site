// Reservation page: our trailer turning on a large round stage (owner 2026-11-30: […]; then: […]).
// The model is the site's own intro trailer in the gloss black of the real trailer's photos. The still picture in the
// page is the fallback: it stays if WebGL or the model cannot start.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js';
import {Reflector} from 'three/addons/objects/Reflector.js';

const REVISION = 'intro-trailer-plate-20261201b';
const MODELS = {'20': `assets/real-trailer/intro-trailer-plate-20.glb?v=${REVISION}`, '16': `assets/real-trailer/intro-trailer-plate-16.glb?v=${REVISION}`};
const STAGE_RADIUS = 5.4;          // metres: a wide turntable round a 6 m trailer
const TURN_SECONDS = 28;           // one full turn
const START_ANGLE = -.62;          // front corner toward the viewer, passenger side showing
const BLACK = 0x050708;
const BUMP = 1;                   // strength of a wall texture, if the model's paint carries one (the 12-01 model's walls are plain)
const PLATE = 1.25;               // 12-01 owner: the dotted texture belongs on the door edges and the nose-edge panels (black diamond plate), not the walls

const section = document.querySelector('section.reserve-stage');
if (section) {
  const caption = section.querySelector('.rv-preview figcaption');
  const showSize = size => { if (caption && MODELS[size]) caption.textContent = `Jet black · ${size} ft selected`; };
  section.addEventListener('rs:enter', event => showSize(event.detail));
  section.addEventListener('rs:size', event => showSize(event.detail));
  const fallback = () => { section.classList.remove('rs-live'); section.dataset.viewer = 'image'; };
  const probe = document.createElement('canvas');
  // 12-02: where the browser has no working graphics chip it still offers WebGL, drawn by the processor. This stage
  // froze the page there (2 pictures a second; a lab browser reported "page stopped responding", and search engines
  // and speed tests load pages the same way). Those visitors get the still picture: the context is asked for in the
  // form that fails on such machines, and the name of what draws it is checked as well (Chrome's own processor
  // drawing passes the first test).
  const strict = {failIfMajorPerformanceCaveat: true};
  const gl = probe.getContext('webgl2', strict) || probe.getContext('webgl', strict);
  const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
  const drawnBy = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  if (gl && !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(drawnBy)) { try { start(section, fallback); } catch (error) { fallback(); } } else fallback();
}

// What the gloss black mirrors. The owner wants the trailer PLAIN black and glossy (11-30), so the band that the flat
// walls reflect (just under the horizon, seen from the raised camera) is kept dark, with only a faint sheen along
// the top edge. The studio's lights sit just ABOVE the horizon: a thin line of light all the way round with six
// brighter light boxes in it (edges, the nose and the fenders pick them up as the trailer turns), a soft glow above
// that, and a soft light from below for the undersides. A small HDR panorama, drawn here (no download).
// (Putting the light line under the horizon instead turns the walls grey and washes out the white graphics.)
function studioReflections(renderer, lit = false) {     // lit: also light the band the walls mirror (small preview clips)
  const w = 1024, h = 512, data = new Uint16Array(w * h * 4), half = THREE.DataUtils.toHalfFloat;
  const boxes = [[0, 40], [62, 26], [121, 30], [180, 40], [242, 26], [301, 30]];                 // centre°, width°
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let y = 0; y < h; y++) {
    const elevation = 90 - (y + .5) / h * 180;                                                   // +90 = straight up
    const line = smooth(1.1, 1.9, elevation) * (1 - smooth(4.4, 5.6, elevation));                // the line of light
    const sheen = (1 - smooth(-4, 1.9, elevation)) * 0 + smooth(-4, 1.9, elevation) * (1 - smooth(4.6, 11, elevation));   // its soft falloff, reaching a little under the horizon
    const glow = smooth(8, 12, elevation) * (1 - smooth(16, 42, elevation));                     // soft glow above the lights
    const below = smooth(48, 80, -elevation);                                                    // soft light from underneath
    const walls = lit ? smooth(-13, -6, elevation) * (1 - smooth(-2.2, .4, elevation)) : 0;      // what the flat walls mirror
    for (let x = 0; x < w; x++) {
      const azimuth = (x + .5) / w * 360;
      let box = 0;
      for (const [centre, width] of boxes) {
        const d = Math.abs(((azimuth - centre + 540) % 360) - 180);
        box = Math.max(box, 1 - smooth(width / 2 - 4, width / 2 + 2, d));
      }
      const v = .01 + line * (1.9 + 4.2 * box) + sheen * (.45 + 1.1 * box) + glow * .5 + below * .9 + walls * (.30 + .80 * box);
      const i = ((h - 1 - y) * w + x) * 4;                                                       // rows are stored bottom-up
      data[i] = half(v); data[i + 1] = half(v * .985); data[i + 2] = half(v * .96); data[i + 3] = half(1);
    }
  }
  const panorama = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  panorama.mapping = THREE.EquirectangularReflectionMapping; panorama.colorSpace = THREE.LinearSRGBColorSpace;
  panorama.minFilter = panorama.magFilter = THREE.LinearFilter; panorama.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer), map = generator.fromEquirectangular(panorama).texture;
  generator.dispose(); panorama.dispose();
  return map;
}

function radialTexture(size, draw) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

function buildStage(scene, table, pixels) {
  const R = STAGE_RADIUS, flat = mesh => { mesh.rotation.x = -Math.PI / 2; return mesh; };
  // Polished black stage: a dark mirror that shows the trailer upside down under itself.
  const mirror = flat(new Reflector(new THREE.CircleGeometry(R, 128), {color: 0x4a5258, textureWidth: pixels, textureHeight: pixels, clipBias: .002}));
  mirror.position.y = -.004; scene.add(mirror);
  // The pool of light: clear under the trailer, falling to black at the rim. Fine rings and marks turn with the table.
  const pool = radialTexture(1024, (ctx, s) => {
    const c = s / 2, g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(5,7,8,.20)'); g.addColorStop(.45, 'rgba(5,7,8,.40)'); g.addColorStop(.82, 'rgba(5,7,8,.80)'); g.addColorStop(1, 'rgba(5,7,8,.93)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, c, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(190,205,215,.16)'; ctx.lineWidth = 1.5;
    for (const r of [.62, .9]) { ctx.beginPath(); ctx.arc(c, c, c * r, 0, 7); ctx.stroke(); }
    ctx.strokeStyle = 'rgba(190,205,215,.34)'; ctx.lineWidth = 3;
    for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24, long = i % 4 === 0;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * c * (long ? .915 : .935), c + Math.sin(a) * c * (long ? .915 : .935));
      ctx.lineTo(c + Math.cos(a) * c * .965, c + Math.sin(a) * c * .965); ctx.stroke();
    }
  });
  const marks = flat(new THREE.Mesh(new THREE.CircleGeometry(R, 128), new THREE.MeshBasicMaterial({map: pool, transparent: true, depthWrite: false, toneMapped: false})));
  marks.position.y = .002; marks.renderOrder = 1; table.add(marks);
  const shadow = flat(new THREE.Mesh(new THREE.CircleGeometry(R, 96), new THREE.ShadowMaterial({opacity: .62, depthWrite: false})));
  shadow.position.y = .004; shadow.receiveShadow = true; shadow.renderOrder = 2; scene.add(shadow);
  // The stage is a low platform with a line of light round its edge.
  const side = new THREE.Mesh(new THREE.CylinderGeometry(R, R, .24, 160, 1, true), new THREE.MeshStandardMaterial({color: 0x0b0d0f, roughness: .5, metalness: .6}));
  side.position.y = -.124; scene.add(side);
  const light = new THREE.Mesh(new THREE.TorusGeometry(R + .012, .022, 10, 240), new THREE.MeshBasicMaterial({color: new THREE.Color(2.3, 2.5, 2.7)}));
  light.rotation.x = Math.PI / 2; light.position.y = -.03; scene.add(light);
  const glow = radialTexture(512, (ctx, s) => {
    const c = s / 2, g = ctx.createRadialGradient(c, c, c * .62, c, c, c);
    g.addColorStop(0, 'rgba(150,190,215,0)'); g.addColorStop(.13, 'rgba(150,190,215,.34)'); g.addColorStop(.3, 'rgba(120,160,190,.12)'); g.addColorStop(1, 'rgba(120,160,190,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  // A faint glow on the far wall, so the black trailer has an edge against the black room.
  const wall = radialTexture(512, (ctx, s) => {
    const c = s / 2, g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, 'rgba(58,78,92,.95)'); g.addColorStop(.5, 'rgba(34,48,58,.5)'); g.addColorStop(1, 'rgba(20,30,38,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(70, 24), new THREE.MeshBasicMaterial({map: wall, transparent: true, depthWrite: false, fog: false, toneMapped: false}));
  backdrop.position.set(0, 5.2, -30); scene.add(backdrop); scene.userData.backdrop = backdrop;
  // ...and its light lying on the far floor, so the wall does not end in a hard line.
  const lying = radialTexture(256, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, 0, 0, s / 2, 0, s * .98);
    g.addColorStop(0, 'rgba(46,62,74,.85)'); g.addColorStop(.5, 'rgba(30,42,52,.34)'); g.addColorStop(1, 'rgba(20,30,38,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  });
  const spill = flat(new THREE.Mesh(new THREE.PlaneGeometry(70, 22), new THREE.MeshBasicMaterial({map: lying, transparent: true, depthWrite: false, fog: false, toneMapped: false})));
  spill.position.set(0, -.235, -19); spill.renderOrder = -1;
  const floor = flat(new THREE.Mesh(new THREE.CircleGeometry(90, 64), new THREE.MeshBasicMaterial({color: BLACK})));
  floor.position.y = -.245; scene.add(floor, spill);
  const halo = flat(new THREE.Mesh(new THREE.CircleGeometry(R / .64, 96), new THREE.MeshBasicMaterial({map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false})));
  halo.position.y = -.24; scene.add(halo);
}

function start(section, fallback) {
  const host = section.querySelector('.rs-3d'), form = section.querySelector('.rv-rail');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
  const canvas = renderer.domElement;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.append(canvas);
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); stop(); fallback(); }, {once: true});

  const scene = new THREE.Scene(); scene.background = new THREE.Color(BLACK); scene.fog = new THREE.Fog(BLACK, 30, 80);
  scene.environment = studioReflections(renderer);
  const camera = new THREE.PerspectiveCamera(26, 1.6, .3, 200);
  const table = new THREE.Group(); table.rotation.y = START_ANGLE; scene.add(table);
  buildStage(scene, table, Math.min(2048, Math.round(1024 * Math.min(2, devicePixelRatio || 1))));

  // One overhead spotlight on the viewer's side (shadow falls under and behind the trailer), a cool light from behind.
  const key = new THREE.SpotLight(0xfff1e2, 1500, 0, .5, .9, 2);
  key.position.set(3.5, 15, 8.5); key.target.position.set(0, .6, 0); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.blurSamples = 16; key.shadow.bias = -.0002; key.shadow.normalBias = .02;
  key.shadow.camera.near = 6; key.shadow.camera.far = 32;
  const back = new THREE.SpotLight(0x9cc4e8, 420, 0, .8, 1, 2); back.position.set(-5, 8, -13); back.target.position.set(0, 1.2, 0);
  scene.add(key, key.target, back, back.target, new THREE.HemisphereLight(0xdfe8f0, 0x101214, .22));

  const loader = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('./vendor/three/addons/libs/draco/gltf/')), models = {};
  let shown = null;
  function load(size) {
    models[size] ||= loader.loadAsync(MODELS[size]).then(gltf => {
      const model = gltf.scene, box = new THREE.Box3().setFromObject(model);
      model.position.x = -(box.min.x + box.max.x) / 2;                 // the middle of trailer + tongue stands on the table's centre
      model.traverse(node => {
        if (!node.isMesh) return;
        node.castShadow = true;
        const material = node.material;
        if (/lettering|wordmark/i.test(material.name)) {  // the white graphics: ink on a see-through sheet, just proud of the wall
          material.transparent = true; material.depthWrite = false; material.color.set(0xecece6); material.roughness = .24;
          material.polygonOffset = true; material.polygonOffsetFactor = -2; material.polygonOffsetUnits = -2;
          if (material.map) material.map.anisotropy = 8;
          node.castShadow = false; node.renderOrder = 3;
        }
        if (/lens/i.test(material.name)) material.emissiveIntensity = /white/i.test(material.name) ? .8 : 1.15;   // lit, but still amber and red
        if (/diamond plate/i.test(material.name) && material.normalMap) {   // the raised pattern of the edge panels and door frames
          material.normalMap.anisotropy = 8; material.normalScale.set(PLATE, PLATE);
        }
        if (/paint/i.test(material.name)) {          // plain deep black under a clear coat
          material.clearcoat = 1; material.clearcoatRoughness = .03;
          if (material.normalMap) {                  // the skin's fine bumpy-metal texture: the clear coat follows it
            material.normalMap.anisotropy = 8; material.normalScale.set(BUMP, BUMP);
            material.clearcoatNormalMap = material.normalMap; material.clearcoatNormalScale.set(BUMP, BUMP);
          }
        }
      });
      model.visible = false; table.add(model);
      return model;
    });
    return models[size];
  }
  async function show(size) {
    if (!MODELS[size]) return;
    const model = await load(size);
    if (shown && shown !== model) shown.visible = false;
    model.visible = true; shown = model; draw();
  }

  // Layout: the form panel covers the left of the stage on wide screens; the turntable sits in the middle of the rest.
  let width = 1, height = 1, solo = false;                             // solo: the stage alone, for stills and clips
  function layout() {
    width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
    const stacked = solo || section.dataset.reservationStacked === 'true';
    const panel = stacked ? 0 : Math.min(width * .6, parseFloat(section.style.getPropertyValue('--reserve-panel-right')) || 0);
    const free = width - panel;
    const ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5.2e6 / (width * height)));
    renderer.setPixelRatio(ratio); renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fit = solo === 'clip' ? 3.95 : solo ? 4.75 : stacked ? 4.3 : STAGE_RADIUS * 1.07;                    // small screens: fill the picture with the trailer, the stage runs off the sides
    const distance = THREE.MathUtils.clamp(fit / (tan * camera.aspect * (free / width)), 13, 44);
    const lift = stacked ? 0 : Math.min(.07 * height, 70);              // leave the bottom line of the page clear
    camera.position.set(0, 1.95 + distance * .055, distance); camera.lookAt(0, 1.05, 0);
    camera.setViewOffset(width, height, -panel / 2, lift, width, height);
    camera.updateProjectionMatrix(); draw();
  }

  // Turning: on its own, by dragging, and coasting back to its own pace after a drag.
  const pace = reduced ? 0 : 2 * Math.PI / TURN_SECONDS;
  let velocity = pace, dragging = false, lastX = 0, lastMove = 0, resumeAt = 0, running = false, visible = true, last = 0, frame = 0;
  canvas.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    dragging = true; lastX = event.clientX; lastMove = performance.now(); velocity = 0;
    canvas.setPointerCapture(event.pointerId); canvas.classList.add('is-turning'); wake();
  });
  canvas.addEventListener('pointermove', event => {
    if (!dragging) return;
    const now = performance.now(), step = (event.clientX - lastX) * 2.4 * Math.PI / Math.max(320, width);
    table.rotation.y += step; velocity = step / Math.max(.008, (now - lastMove) / 1000) * .5 + velocity * .5;
    lastX = event.clientX; lastMove = now; draw();
  });
  const release = () => { if (!dragging) return; dragging = false; canvas.classList.remove('is-turning'); velocity = THREE.MathUtils.clamp(velocity, -5, 5); resumeAt = performance.now() + 1400; wake(); };
  canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);

  function draw() { if (shown) renderer.render(scene, camera); }
  let slow = 0, judged = 0, dead = false;   // 12-02: a stage that cannot hold 5 pictures a second at its start gives way to the still picture
  function tick(now) {
    frame = 0;
    if (last && judged < 40) { judged++; slow = now - last > 200 ? slow + 1 : 0; if (slow >= 5) { stop(); fallback(); return; } }
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (!dragging) {
      velocity += ((now > resumeAt ? pace : 0) - velocity) * Math.min(1, dt * (now > resumeAt ? 1.6 : 2.4));
      table.rotation.y += velocity * dt;
    }
    draw();
    if (visible && !document.hidden && (dragging || pace || Math.abs(velocity) > .002 || now < resumeAt)) frame = requestAnimationFrame(tick); else running = false;
  }
  function wake() { if (!dead && !running && visible && !document.hidden) { running = true; last = 0; frame = requestAnimationFrame(tick); } }
  function stop() { cancelAnimationFrame(frame); running = false; visible = false; dead = true; }
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; wake(); }).observe(host);
  document.addEventListener('visibilitychange', wake);
  new ResizeObserver(layout).observe(host);
  new MutationObserver(layout).observe(section, {attributes: true, attributeFilter: ['style', 'data-reservation-stacked']});

  section.addEventListener('rs:enter', event => show(event.detail));
  section.addEventListener('rs:size', event => show(event.detail));
  const first = form?.querySelector('input[name="size"]:checked')?.value || section.dataset.open || section.dataset.size || '20';
  section.dataset.viewer = 'loading';
  layout();
  show(MODELS[first] ? first : '20').then(() => {
    section.dataset.viewer = 'interactive'; section.classList.add('rs-live');
    wake();
  }).catch(() => { stop(); fallback(); });
  // For stills and clips: the stage alone. 'clip' = the small homepage preview: the trailer fills the picture, its
  // walls catch the studio's light so it reads at thumbnail size, and the fine skin texture (noise at that size) is off.
  function alone(look) {
    solo = look || true;
    if (look === 'clip') {
      scene.environment = studioReflections(renderer, true); renderer.toneMappingExposure = 1.3;
      scene.userData.backdrop.material.color.setScalar(1.5);
      table.traverse(node => { if (node.isMesh && /paint/i.test(node.material.name)) { node.material.normalScale.set(0, 0); node.material.clearcoatNormalScale.set(0, 0); } });
    }
    layout();
  }
  window.reserveTurntable = {table, camera, draw, hold(angle) { stop(); visible = true; table.rotation.y = angle; draw(); }, solo: alone};   // for stills and checks
}

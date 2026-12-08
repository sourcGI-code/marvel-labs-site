// Reservation page: pictures of the trailer, one per side, in place of the live 3D stage.
// Each picture is placed so that the TRAILER (its box inside the picture, listed below) fills the free part of
// the stage: right of the order panel on wide screens, the whole width on phones. Whatever a picture does not
// cover fades into the stage's black. The first picture is already in the page, so it shows without this script.
// The last entry, 360°, is a render of the same trailer turned in 72 steps. Nothing of it is fetched until a
// visitor opens it (or points at its small picture).
const REVISION = 'hangar-20261202e';
const FOLDER = 'assets/reserve-views';
const WIDTHS = [1280, 1920, 2752];
const ASPECT = 2752 / 1536;
const SPIN = {steps: 72, aspect: 3 / 2, small: 1200, large: 2400};   // spin/SIZE/WIDTH/f000..f071.webp, 5 degrees apart
// Where the trailer sits inside each picture: [left, top, right, bottom] as fractions of the picture.
const VIEWS = [
  // scale: the 16 ft picture is drawn smaller than the 20 ft one (12-08: the two looked the same size); its nose and wheels keep their place
  {key: 'front', label: 'Front', box: {'20': [.21, .11, .99, .81], '16': [.21, .11, .99, .79]}, scale: {'16': .82}},
  {key: 'side', label: 'Side', box: {'20': [.07, .19, .95, .77]}},
  {key: 'rear', label: 'Rear', box: {'20': [.25, .12, .90, .76], '16': [.24, .06, .90, .78]}},
  {key: 'driver', label: 'Driver side', box: {'20': [.14, .16, .81, .78]}},
  // one camera for both sizes, so here the 16 ft really shows shorter than the 20 ft: the same box for both
  {key: 'spin', label: '360°', spin: true, box: {'20': [.15, .27, .85, .70], '16': [.15, .27, .85, .70]}},
];

const section = document.querySelector('section.reserve-stage');
const stage = section?.querySelector('.rvv');
if (section && stage) start();

function start() {
  const form = section.querySelector('form.rv-rail'), caption = section.querySelector('.rv-preview figcaption');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const layers = [...stage.querySelectorAll('img.rvv-pic')];
  while (layers.length < 2) { const img = document.createElement('img'); img.className = 'rvv-pic'; img.alt = ''; img.decoding = 'async'; stage.append(img); layers.push(img); }
  let size = layers[0].dataset.size || '20', view = layers[0].dataset.view || 'front', current = layers[0], token = 0;
  const viewsOf = s => VIEWS.filter(v => v.box[s]);
  const source = (s, key, width) => `${FOLDER}/${s}-${key}-${width}.webp?v=${REVISION}`;

  const nav = document.createElement('div'); nav.className = 'rvv-nav'; nav.setAttribute('role', 'group'); nav.setAttribute('aria-label', 'Views of the trailer');
  stage.append(nav);
  function drawNav() {
    const list = viewsOf(size); nav.hidden = list.length < 2; nav.textContent = '';
    if (list.length < 2) return;
    for (const v of list) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.view = v.key;
      button.setAttribute('aria-pressed', String(v.key === view)); button.setAttribute('aria-label', `${v.label} view`);
      const img = document.createElement('img'); img.src = `${FOLDER}/${size}-${v.key}-thumb.webp?v=${REVISION}`; img.alt = ''; img.loading = 'lazy'; img.width = 160; img.height = 90;
      const label = document.createElement('span'); label.textContent = v.label;
      button.append(img, label); nav.append(button);
    }
  }
  nav.addEventListener('click', event => { const button = event.target.closest('button[data-view]'); if (button) show(size, button.dataset.view); });
  nav.addEventListener('pointerover', event => { if (event.target.closest('button[data-view="spin"]')) spinSet(size); });   // pointing at 360 starts its frames

  // The bar under the turning trailer: says that it turns, and turns it from the keyboard too.
  const turnBar = document.createElement('label'); turnBar.className = 'rvv-turn'; turnBar.hidden = true;
  const turnText = document.createElement('span'); turnText.textContent = 'Drag to turn';
  const range = document.createElement('input'); range.type = 'range'; range.min = '0'; range.max = String(SPIN.steps - 1); range.step = '1'; range.value = '0';
  range.setAttribute('aria-label', 'Turn the trailer');
  turnBar.append(turnText, range); stage.append(turnBar);

  // The free part of the stage and each picture's place in it.
  function place() {
    const host = stage.getBoundingClientRect(); if (!host.width || !host.height) return;
    stage.style.removeProperty('--rvv-row'); stage.classList.remove('is-tight', 'is-covered', 'no-bar');   // measure the row where it usually sits
    const rail = form?.getBoundingClientRect();
    const beside = !!rail && rail.width < host.width * .7 && rail.top < host.bottom - 40 && rail.bottom > host.top + 40;   // the order panel lies over the stage's left
    const left = beside ? Math.max(0, rail.right - host.left) : 0, pad = Math.max(8, host.width * .012);
    const free = {x: left + pad, y: host.height * (beside ? .045 : .03), w: host.width - left - 2 * pad, h: host.height * (beside ? .80 : .74)};
    const row = nav.hidden ? null : nav.getBoundingClientRect();
    if (row) free.h = Math.min(free.h, row.top - host.top - free.y - 6);   // never under the row of small pictures
    let mid = free.x + free.w / 2;
    // The analytics prompt (first visit, bottom right of the screen) must not lie on the row or the bar: they move
    // beside it, in the small size if that is what fits, else above it; with no room at all they wait until it is answered.
    const prompt = promptBox();
    if (prompt && row) {
      const bar = turnBar.hidden ? null : turnBar.getBoundingClientRect(), widest = Math.max(row.width, bar ? bar.width : 0);
      const edge = prompt.left - host.left, fits = width => edge - free.x >= width + 8;      // edge: where the prompt begins, its gap included
      if (row.bottom > prompt.top && mid + widest / 2 > edge) {
        if (fits(widest)) mid = edge - widest / 2;                                             // moved no further than it has to
        else {
          stage.classList.add('is-tight');
          const tight = Math.max(nav.getBoundingClientRect().width, bar ? turnBar.getBoundingClientRect().width : 0);
          if (fits(tight)) mid = Math.min(mid, edge - tight / 2);
          else {
            stage.classList.remove('is-tight');
            const top = prompt.top - row.height;
            if (top >= host.top + 4) { stage.style.setProperty('--rvv-row', `${Math.round(host.bottom - prompt.top)}px`); if (bar && top - (row.top - bar.top) < host.top + 4) stage.classList.add('no-bar'); }
            else stage.classList.add('is-covered');
          }
        }
      }
    }
    stage.style.setProperty('--rvv-mid', `${mid}px`);
    stage.classList.toggle('is-beside', beside);
    for (const pic of canvas ? [...layers, canvas] : layers) {
      const v = VIEWS.find(item => item.key === pic.dataset.view), box = v?.box[pic.dataset.size]; if (!box) continue;
      const aspect = v.spin ? SPIN.aspect : ASPECT, bw = box[2] - box[0], bh = box[3] - box[1];
      const room = v.spin ? free.h - 44 : free.h;                         // the turning trailer stays clear of its bar too
      const full = Math.min(free.w / bw, room / bh * aspect), k = v.scale?.[pic.dataset.size] || 1, w = full * k, h = w / aspect;
      const x = free.x + (free.w - bw * full) / 2 - box[0] * full + box[2] * (full - w), y = free.y + (room - bh * full / aspect) / 2 - box[1] * full / aspect + box[3] * (full - w) / aspect;
      pic.style.width = `${w.toFixed(1)}px`; pic.style.height = `${h.toFixed(1)}px`; pic.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
      if (pic.tagName === 'IMG') pic.sizes = `${Math.ceil(w)}px`;
    }
    stage.classList.add('is-placed');
  }

  function promptBox() {                             // site-analytics.js says where its prompt is while it is open
    const root = document.documentElement; if (root.dataset.analyticsPrompt !== 'open') return null;
    const cs = getComputedStyle(root), side = parseFloat(cs.getPropertyValue('--marvel-consent-side')), room = parseFloat(cs.getPropertyValue('--marvel-consent-room'));
    return side > 0 && room > 0 ? {left: window.innerWidth - side, top: window.innerHeight - room} : null;
  }

  async function show(nextSize, nextView) {
    const list = viewsOf(nextSize); if (!list.length) return;
    const v = list.find(item => item.key === nextView) || list[0];
    if (nextSize === size && v.key === view && current.dataset.size === size && current.dataset.view === view) return;
    size = nextSize; view = v.key; const mine = ++token;
    if (caption) caption.textContent = `Jet black · ${size} ft selected`;
    drawNav(); stopMotion(true);
    let next;
    if (v.spin) {
      if (!canvas) {
        canvas = document.createElement('canvas'); canvas.className = 'rvv-pic rvv-spin'; canvas.width = SPIN.small; canvas.height = SPIN.small / SPIN.aspect;
        canvas.setAttribute('role', 'img'); ctx = canvas.getContext('2d'); stage.insertBefore(canvas, nav);
      }
      next = canvas; next.dataset.size = size; next.dataset.view = view; next.setAttribute('aria-label', `The Marvel Labs trailer, ${size} ft, a view that turns`);
      place();
      const set = spinSet(size); await set.first;
      if (mine !== token) return;
      resting = true; drawSpin();
      set.all.then(() => { if (mine === token && !drag) { rest(); firstSweep(); } });
    } else {
      next = layers[0] === current ? layers[1] : layers[0];
      next.dataset.size = size; next.dataset.view = view; next.alt = `The Marvel Labs trailer, ${size} ft, ${v.label.toLowerCase()} view`;
      place();
      next.srcset = WIDTHS.map(width => `${source(size, view, width)} ${width}w`).join(', '); next.src = source(size, view, 1920);
      try { await next.decode(); } catch (error) { /* shown as it loads */ }
      if (mine !== token) return;
    }
    if (next !== current) { current.classList.remove('is-on'); next.classList.add('is-on'); current = next; }
    stage.classList.toggle('is-spin', !!v.spin); turnBar.hidden = !v.spin;
    place(); warm();
  }
  function step(by) { const list = viewsOf(size); if (list.length < 2) return; const i = list.findIndex(v => v.key === view); show(size, list[(i + by + list.length) % list.length].key); }
  function warm() {                                  // fetch this size's other photographs while the visitor looks at one
    const sizes = current.tagName === 'IMG' ? current.sizes : '100vw';
    const run = () => { for (const v of viewsOf(size)) if (v.key !== view && !v.spin) { const img = new Image(); img.sizes = sizes; img.srcset = WIDTHS.map(width => `${source(size, v.key, width)} ${width}w`).join(', '); } };
    (window.requestIdleCallback || (f => setTimeout(f, 600)))(run);
  }

  // ---- 360: the trailer turned in 72 steps, drawn on a canvas. Small frames while it moves, the sharp one at rest.
  const spins = {};                                  // size -> {small: [72 pictures], large: step -> picture, first, all}
  let canvas = null, ctx = null, turn = 0, resting = true, glide = 0, sweep = 0, sweepFrom = 0, swept = false, drag = null;
  const wrap = n => ((Math.round(n) % SPIN.steps) + SPIN.steps) % SPIN.steps;
  const apart = (p, q) => Math.min(wrap(p - q), wrap(q - p));
  const frame = (s, width, i) => `${FOLDER}/spin/${s}/${width}/f${String(i).padStart(3, '0')}.webp?v=${REVISION}`;
  function spinSet(s) {
    if (spins[s]) return spins[s];
    const set = spins[s] = {small: new Array(SPIN.steps), large: new Map()}, here = wrap(turn);
    const fetchFrame = i => new Promise(resolve => {
      const img = new Image(); img.decoding = 'async';
      img.onload = () => { set.small[i] = img; if (spins[size] === set && view === 'spin' && (i === wrap(turn) || !set.small[wrap(turn)])) drawSpin(); resolve(); };
      img.onerror = () => resolve();
      img.src = frame(s, SPIN.small, i);
    });
    set.first = fetchFrame(here);                    // the step on screen first, then the rest, nearest first
    const others = [...Array(SPIN.steps).keys()].filter(i => i !== here).sort((p, q) => apart(p, here) - apart(q, here));
    set.all = set.first.then(() => Promise.all(others.map(fetchFrame)));
    return set;
  }
  function drawSpin() {
    const set = spins[size]; if (!set || !canvas) return;
    const i = wrap(turn);
    let img = (resting && set.large.get(i)) || set.small[i];
    for (let d = 1; !img && d <= SPIN.steps / 2; d++) img = set.small[wrap(i + d)] || set.small[wrap(i - d)];   // not in yet: the nearest step that is
    if (!img) return;
    if (canvas.width !== img.naturalWidth) { canvas.width = img.naturalWidth; canvas.height = img.naturalHeight; }
    ctx.drawImage(img, 0, 0);
    range.value = String(i); range.setAttribute('aria-valuetext', `${i * 5} degrees`);
  }
  function rest() {                                  // standing still: fetch the sharp frame if the picture is shown larger than the small one
    resting = true; turn = wrap(turn); drawSpin();
    const set = spins[size], i = turn; if (!set || !canvas || set.large.has(i)) return;
    if (parseFloat(canvas.style.width) * (window.devicePixelRatio || 1) < SPIN.small * 1.02) return;
    set.large.set(i, null);
    const img = new Image(); img.decoding = 'async';
    img.onload = () => { set.large.set(i, img); if (resting && view === 'spin' && spins[size] === set && wrap(turn) === i) drawSpin(); };
    img.onerror = () => set.large.delete(i);
    img.src = frame(size, SPIN.large, i);
  }
  function stopMotion(leaving) {                     // leaving the view in the middle of the first turn: back to where it began
    if (sweep && leaving) { turn = sweepFrom; resting = true; }
    cancelAnimationFrame(glide); cancelAnimationFrame(sweep); glide = sweep = 0;
  }
  function coast(speed) {                            // let go while it moves: it runs on a little, then settles
    if (Math.abs(speed) < .004 || reduced.matches) return rest();
    let last = performance.now();
    const tick = now => {
      const dt = Math.min(50, now - last); last = now; turn += speed * dt; speed *= Math.pow(.92, dt / 16.7);
      if (Math.abs(speed) < .0025) { glide = 0; return rest(); }
      resting = false; drawSpin(); glide = requestAnimationFrame(tick);
    };
    glide = requestAnimationFrame(tick);
  }
  function firstSweep() {                            // once, the first time it is opened: one slow full turn shows that it turns
    if (swept || reduced.matches) return; swept = true;
    const from = sweepFrom = turn, began = performance.now(), ms = 5200;
    const tick = now => {
      const t = Math.min(1, (now - began) / ms), eased = t < .5 ? 2 * t * t : 1 - Math.pow(2 - 2 * t, 2) / 2;
      turn = from + SPIN.steps * eased;
      if (t >= 1) { sweep = 0; turn = from; return rest(); }
      resting = false; drawSpin(); sweep = requestAnimationFrame(tick);
    };
    sweep = requestAnimationFrame(tick);
  }
  range.addEventListener('input', () => { stopMotion(); stage.classList.add('has-turned'); turn = Number(range.value); resting = false; drawSpin(); });
  range.addEventListener('change', rest);

  // Drag sideways: on the 360 view it turns the trailer; on a photograph a swipe steps to the next one. Arrow keys step too.
  const perStep = () => Math.max(5, stage.clientWidth / 60);   // pixels of drag for one 5 degree step
  let downX = null;
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('.rvv-nav, .rvv-turn')) return;
    if (view === 'spin' && current === canvas) { stopMotion(); drag = {x: event.clientX, turn, lastX: event.clientX, lastT: event.timeStamp, speed: 0}; stage.classList.add('is-turning', 'has-turned'); }
    else downX = event.clientX;
  });
  window.addEventListener('pointermove', event => {
    if (!drag) return;
    const dt = Math.max(1, event.timeStamp - drag.lastT);
    drag.speed = .7 * drag.speed + .3 * (event.clientX - drag.lastX) / perStep() / dt;     // steps per millisecond
    drag.lastX = event.clientX; drag.lastT = event.timeStamp;
    turn = drag.turn + (event.clientX - drag.x) / perStep(); resting = false; drawSpin();
  });
  window.addEventListener('pointerup', event => {
    if (drag) { const speed = event.timeStamp - drag.lastT < 80 ? drag.speed : 0; drag = null; stage.classList.remove('is-turning'); coast(speed); return; }
    if (downX === null) return; const dx = event.clientX - downX; downX = null; if (Math.abs(dx) > 44) step(dx < 0 ? 1 : -1);
  });
  window.addEventListener('pointercancel', () => { downX = null; if (drag) { drag = null; stage.classList.remove('is-turning'); rest(); } });
  nav.addEventListener('keydown', event => { if (event.key === 'ArrowRight') { step(1); event.preventDefault(); } else if (event.key === 'ArrowLeft') { step(-1); event.preventDefault(); } });

  section.addEventListener('rs:enter', event => show(String(event.detail), view));
  section.addEventListener('rs:size', event => show(String(event.detail), view));
  form?.addEventListener('change', event => { if (event.target.name === 'size') show(event.target.value, view); });
  new ResizeObserver(place).observe(stage);
  if (form) new ResizeObserver(place).observe(form);
  new MutationObserver(place).observe(section, {attributes: true, attributeFilter: ['style', 'class', 'data-reservation-stacked']});
  let queued = 0;                                    // the prompt opens, resizes or closes
  new MutationObserver(() => { queued ||= requestAnimationFrame(() => { queued = 0; stage.classList.add('is-moving'); place(); setTimeout(() => stage.classList.remove('is-moving'), 400); }); })
    .observe(document.documentElement, {attributes: true, attributeFilter: ['data-analytics-prompt', 'style']});

  section.dataset.viewer = 'image';
  drawNav(); place(); warm();
  const first = form?.querySelector('input[name="size"]:checked')?.value || section.dataset.size || '20';
  if (first !== size) show(first, view);
  window.reserveViews = {show, step, place, get state() { return {size, view, turn: wrap(turn), resting}; }};   // for checks
}

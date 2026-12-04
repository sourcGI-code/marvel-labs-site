// Phone page (2026-12-02). On phones and upright tablets the homepage is an ordinary document: it scrolls like any
// page, and the two films play in place as plain inline videos. A film never decides whether the page can be read or
// scrolled: if it cannot play (autoplay refused, slow network, a phone that cannot decode it) its still stays and a
// tap starts it. The staged presentation is not loaded at all here; ?stage on the address brings it back.
import {loadFilmSources} from './film-sources-hqworld4.js?v=workday-hd-20261122';
import {captions, filmRevision} from './phone-flow-captions.js?v=flow-20261202b';

const $ = selector => document.querySelector(selector);
const connection = navigator.connection;
const stillOnly = matchMedia('(prefers-reduced-motion: reduce)').matches || !!connection?.saveData;
// A weak line gets the lighter copy of the See-it-work film from the start. Many weak LTE lines still report "4g",
// so the measured speed counts too; a phone that reports neither is watched for stalls instead (see seeItWork).
const slowLine = /(^|-)2g$|^3g$/.test(connection?.effectiveType || '') || (connection?.downlink > 0 && connection.downlink < 1.5);
const address = (entry, file) => `${entry.mediaBase || entry.base}/${file}?v=${entry.revision}`;

function inlineFilm(src) {
  const video = document.createElement('video');
  video.className = 'flow-film';
  video.muted = true; video.defaultMuted = true; video.playsInline = true;
  video.setAttribute('muted', ''); video.setAttribute('playsinline', '');
  video.disablePictureInPicture = true; video.disableRemotePlayback = true;
  video.src = src;
  return video;
}
// Run `tick` on every picture while the film plays (timeupdate alone fires only about four times a second).
function whilePlaying(video, tick) {
  let frame = 0;
  const loop = () => { tick(); frame = video.paused ? 0 : requestAnimationFrame(loop); };
  video.addEventListener('playing', () => { if (!frame) frame = requestAnimationFrame(loop); });
  video.addEventListener('timeupdate', tick);
  video.addEventListener('seeked', tick);
}

// 1. The opening. The headline and the reserve button are on the page from the first paint; the film plays once in
// its own box below them and rests on its last picture. No film within three seconds = the still (the style sheet
// shows it by itself, so this also holds when this script never arrives).
function opening(sources) {
  const host = $('#hero-visual'), entry = sources.opening;
  if (!host) return;
  if (stillOnly || !entry?.videoFile) { host.dataset.film = 'still'; return; }
  const end = entry.duration || entry.rewind?.start || Infinity;   // the file carries a reversed copy after this point
  const video = inlineFilm(address(entry, entry.videoFile));
  video.preload = 'auto'; video.setAttribute('aria-hidden', 'true'); video.tabIndex = -1;
  let over = false;   // rested, failed or left the screen: nothing more happens here
  // The browser would go on loading the whole file (it is twice as long as what is shown) while the visitor is
  // already further down the page. Once the film has played, is given up or has left the screen, its download is let
  // go, so the next film has the whole line.
  const release = () => { video.removeAttribute('src'); video.load(); };
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'flow-play'; button.setAttribute('aria-label', 'Play the film');
  button.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
  const giveUp = () => { if (over) return; over = true; clearTimeout(patience); video.pause(); host.dataset.film = 'still'; button.remove(); release(); };
  // A slow line: the still shows after three seconds (the style sheet does that by itself) and the film takes its
  // place as soon as it can play. Only a film that has still not started after twenty seconds is let go.
  const patience = setTimeout(giveUp, 20000);
  video.addEventListener('playing', () => {
    if (over) return;
    clearTimeout(patience); button.remove(); host.dataset.film = 'playing';
  });
  video.addEventListener('error', giveUp);
  // A phone that will not start a film by itself (Low Power Mode, data saver) shows the still with a play button.
  const start = () => video.play().catch(error => {
    if (over || error?.name === 'AbortError') return;
    if (error?.name !== 'NotAllowedError') { giveUp(); return; }
    clearTimeout(patience); host.dataset.film = 'tap'; host.append(button);
  });
  button.addEventListener('click', () => { button.remove(); start(); });
  // The film rests on its last picture: a drawing of that picture takes the film's place.
  function rest() {
    if (host.dataset.film !== 'playing') return;
    over = true; video.pause(); host.dataset.film = 'done';
    try {
      if (!video.videoWidth) throw new Error('no picture');
      const picture = document.createElement('canvas');
      picture.width = video.videoWidth; picture.height = video.videoHeight;
      picture.getContext('2d').drawImage(video, 0, 0);
      picture.className = 'flow-film'; picture.setAttribute('aria-hidden', 'true');
      video.replaceWith(picture);
    } catch { video.remove(); }   // the still under it shows the same scene
    release();
  }
  whilePlaying(video, () => { if (video.currentTime >= end - .03) rest(); });
  new IntersectionObserver(([seen], watch) => {
    const film = host.dataset.film;
    if (film === 'done' || film === 'still') { watch.disconnect(); return; }
    if (seen.isIntersecting || !seen.boundingClientRect.height) return;   // no height: the page is not laid out yet
    watch.disconnect();
    if (film === 'playing') { over = true; video.pause(); host.dataset.film = 'still'; release(); } else giveUp();
  }).observe(host);
  host.append(video);
  start();
}

// 2. See it work. The film plays while it is on screen and pauses when it leaves; the chapter row jumps to a chapter;
// the caption card follows the film. A tap on the film pauses or plays it.
function seeItWork(sources) {
  const host = $('#tour-visual'), pin = host?.closest('.pin'), entry = sources.fieldMobile || sources.field;
  if (!host || !pin || !entry) return;
  const card = pin.querySelector('.tour-copy'), chapters = [...pin.querySelectorAll('.tour-chapters li')];
  const field = id => document.getElementById(id);
  const duration = entry.timelineFrames / (entry.motionFps || 30);   // the file carries a reversed copy after this point
  const stillAddress = index => `${entry.base}/mobile-step-${captions[index].still}.webp?v=${entry.revision}`;
  const fallback = host.querySelector('.scene-fallback img');
  // The captions are made for one cut of the film. If another cut is installed they would name the wrong scene, so
  // the film then plays without its caption card and chapter row (the style sheet hides both) until they are re-made.
  const current = filmRevision === entry.revision;
  if (!current) { pin.dataset.captions = 'stale'; console.warn(`Phone page: captions are for ${filmRevision}, the film is ${entry.revision}.`); }
  let shown = -1, shownAt = 0;
  function show(index, withStill = false) {
    if (!current) return;
    if (withStill && fallback) fallback.src = stillAddress(index);
    if (index === shown) return;
    shown = index; shownAt = performance.now();
    const caption = captions[index];
    field('tour-count').textContent = caption.count;
    field('tour-kicker').textContent = caption.kicker;
    field('tour-title').innerHTML = caption.title;
    field('tour-copy').textContent = caption.copy;
    field('field-status').textContent = caption.status;
    chapters.forEach((item, chapter) => { if (chapter === caption.chapter) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current'); });
  }
  // The card keeps the height of its longest caption, so the film below it does not move when the caption changes.
  function holdCardHeight() {
    const keep = Math.max(0, shown);
    let tallest = 0;
    card.style.minHeight = '';
    for (let index = 0; index < captions.length; index++) { show(index); tallest = Math.max(tallest, card.getBoundingClientRect().height); }
    show(keep);
    card.style.minHeight = Math.ceil(tallest) + 'px';
  }
  let cardWidth = 0;
  const fitCard = () => { const width = Math.round(card.getBoundingClientRect().width); if (width && width !== cardWidth) { cardWidth = width; holdCardHeight(); } };
  fitCard(); addEventListener('resize', fitCard); document.fonts?.ready.then(() => { cardWidth = 0; fitCard(); });
  if (fallback) { delete fallback.dataset.deferredSrc; fallback.src = stillAddress(0); }   // not the desktop still
  show(0);

  const chapterStart = chapter => captions.findIndex(caption => caption.chapter === chapter);
  if (stillOnly || !entry.videoFile) {
    host.dataset.film = 'unavailable';
    chapters.forEach((item, chapter) => item.querySelector('button')?.addEventListener('click', () => show(chapterStart(chapter), true)));
    return;
  }
  const lite = entry.liteVideoFile ? address(entry, entry.liteVideoFile) : '';
  let light = slowLine && !!lite;
  const video = inlineFilm(light ? lite : address(entry, entry.videoFile));
  video.preload = 'none'; video.poster = stillAddress(0);
  video.setAttribute('aria-label', 'Film: one working day with the trailer, from unloading at the job to dropping off the packaged product');
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'flow-play';
  button.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
  let wanted = false, onScreen = false, finished = false;   // wanted: the visitor has not paused it themselves
  const label = () => button.setAttribute('aria-label', finished ? 'Play the film again' : 'Play the film');
  const state = value => { host.dataset.film = value; label(); };
  const play = () => { const started = video.play(); started?.catch(() => { if (video.paused) state('paused'); }); };
  function seek(time) {
    finished = false;
    if (video.readyState >= 1) video.currentTime = time;
    else video.addEventListener('loadedmetadata', () => { video.currentTime = time; }, {once: true});
  }
  function toggle() {
    if (host.dataset.film === 'unavailable') return;
    if (!video.paused) { wanted = false; video.pause(); return; }
    if (finished) seek(0);
    wanted = true; play();
  }
  video.addEventListener('click', toggle); button.addEventListener('click', toggle);
  // The film keeps stopping to load: change to the lighter copy once, at the same moment of the film. A jump to
  // another chapter loads too; that is not a stall, so the two and a half seconds after a jump do not count.
  let waits = 0, waitTimer = 0, calmUntil = 0, lastTime = 0, retried = false;
  const jumped = () => { calmUntil = performance.now() + 2500; clearTimeout(waitTimer); };
  video.addEventListener('seeking', jumped);
  function reload(src) {
    const at = video.currentTime || lastTime;
    jumped(); video.src = src; video.load(); seek(at);
    if (wanted && onScreen) play();
  }
  function lighter() {
    clearTimeout(waitTimer);
    if (light || !lite || host.dataset.film === 'unavailable') return false;
    light = true; reload(lite);
    return true;
  }
  video.addEventListener('waiting', () => {
    if (light || !lite || video.seeking || performance.now() < calmUntil) return;
    if (++waits >= 3) { lighter(); return; }
    clearTimeout(waitTimer); waitTimer = setTimeout(lighter, 4000);
  });
  for (const type of ['playing', 'pause']) video.addEventListener(type, () => clearTimeout(waitTimer));
  video.addEventListener('playing', () => state('playing'));
  video.addEventListener('pause', () => { if (host.dataset.film !== 'unavailable') state(finished ? 'ended' : 'paused'); });
  video.addEventListener('error', () => {
    // One failed request must not cost the visitor the film: the lighter copy first, then one more try, then the still.
    if (lighter()) return;
    if (!retried) { retried = true; reload(video.currentSrc || video.src); return; }
    state('unavailable'); video.remove(); button.remove();
    if (fallback) fallback.src = stillAddress(Math.max(0, shown));
  });
  whilePlaying(video, () => {
    const time = video.currentTime;
    if (time >= duration - .04 && !video.seeking) { finished = true; wanted = false; if (!video.paused) video.pause(); else state('ended'); show(captions.length - 1); return; }
    lastTime = time;
    let index = 0;
    while (index + 1 < captions.length && captions[index + 1].t <= time + .001) index++;
    if (index === shown + 1 && performance.now() - shownAt < 2500) return;   // a step shorter than that still gets read
    show(index);
  });
  chapters.forEach((item, chapter) => item.querySelector('button')?.addEventListener('click', () => {
    const index = chapterStart(chapter);
    show(index, true);
    if (host.dataset.film === 'unavailable') return;
    seek(captions[index].t + .01); wanted = true; play();
  }));
  // A sideways swipe on the film changes step: to the right = the next step, to the left = the one before. Up and down
  // still scroll the page (the style sheet keeps vertical panning for the browser).
  let touch = null;
  host.addEventListener('touchstart', event => { const t = event.touches[0]; touch = event.touches.length === 1 ? {x: t.clientX, y: t.clientY} : null; }, {passive: true});
  host.addEventListener('touchend', event => {
    if (!touch) return;
    const t = event.changedTouches[0], dx = t.clientX - touch.x, dy = t.clientY - touch.y; touch = null;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    const time = video.currentTime || lastTime;
    let at = 0;
    while (at + 1 < captions.length && captions[at + 1].t <= time + .001) at++;
    const last = captions[captions.length - 1].chapter;
    const chapter = Math.min(last, Math.max(0, captions[at].chapter + (dx > 0 ? 1 : -1)));
    const index = chapterStart(chapter);
    show(index, true);
    if (host.dataset.film === 'unavailable') return;
    seek(captions[index].t + .01); wanted = true; play();
  }, {passive: true});
  state('paused');
  host.append(video, button);
  wanted = true;
  new IntersectionObserver(([entry]) => {
    const now = entry.intersectionRatio >= .6, gone = entry.intersectionRatio < .2;
    if (now && !onScreen) { onScreen = true; if (wanted && !finished && video.paused) play(); }
    else if (gone && onScreen) { onScreen = false; if (!video.paused) video.pause(); }
  }, {threshold: [0, .2, .6, 1]}).observe(host);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (!video.paused) video.pause(); }
    else if (onScreen && wanted && !finished) play();
  });
}

// 3. The app. Its six features switch the handset's screen; a feature tapped while the handset is mostly off screen
// brings the handset back into view, so the tap always shows something.
function appDemo() {
  const section = $('#app'), phone = section?.querySelector('.crew-phone');
  if (!phone) return;
  section.querySelectorAll('[data-app-route]').forEach(button => button.addEventListener('click', () => {
    const box = phone.getBoundingClientRect(), seen = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
    if (seen < box.height * .6) phone.scrollIntoView({block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }));
}

try { appDemo(); } catch (error) { console.warn('Phone page: the app features do not move the page.', error); }
const sources = await loadFilmSources();
for (const part of [opening, seeItWork]) { try { part(sources); } catch (error) { console.warn('Phone page: a film is shown as a still.', error); } }
document.documentElement.dataset.flowReady = 'true';

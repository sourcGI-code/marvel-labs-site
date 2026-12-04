/* Reserve links beat once, the first time each one is seen: the same beat as the intro's Reserve button (grow a
   little, fill with the accent colour, settle back). The intro's own button keeps its three beats; where the page
   does not already animate it (the plain phone page), this script gives it those three. No motion with
   "reduce motion". */
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('animate' in Element.prototype)) return;
  const TICK = 200, BEAT_MS = 1700, INTRO_DELAY_MS = 900, TOP_WAIT_MS = 3000, WAIT_MS = 1500;
  const style = document.createElement('style');
  style.textContent = `
@keyframes reserve-once{0%,18%,100%{scale:1;background-color:var(--rb-bg,transparent);box-shadow:0 0 0 0 rgba(77,216,232,0),0 0 0 0 rgba(77,216,232,0)}48%,62%{scale:1.075;background-color:var(--accent,#4dd8e8);box-shadow:0 0 0 var(--rb-pad,0px) var(--accent,#4dd8e8),0 0 28px calc(3px + var(--rb-pad,0px)) rgba(77,216,232,.45)}}
@keyframes reserve-once-ink{0%,18%,100%{color:var(--rb-ink,currentColor)}48%,62%{color:var(--bg,#0a0c0d);text-shadow:none}}
@keyframes reserve-once-arrow{0%,18%,100%{filter:none}48%,62%{filter:brightness(0)}}
.reserve-once{animation:reserve-once 1.7s ease-in-out var(--rb-wait,0s) var(--rb-n,1),reserve-once-ink 1.7s ease-in-out var(--rb-wait,0s) var(--rb-n,1)!important;transform-origin:50% 50%}
.reserve-once>span{animation:reserve-once-arrow 1.7s ease-in-out var(--rb-wait,0s) var(--rb-n,1)!important}
.reserve-once:is(:hover,:focus-visible),.reserve-once:is(:hover,:focus-visible)>span{animation-play-state:paused!important}`;
  document.head.append(style);

  const introButton = () => document.querySelector('#top #platform-story .offer-actions .offer-button');
  const pageAnimates = el => /reserve-beat/.test(getComputedStyle(el).animationName);
  const done = new WeakSet(), seenFor = new WeakMap();

  function onScreen(a) {
    if (a.checkVisibility && !a.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    const r = a.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return false;
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0), h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (w < r.width * .9 || h < r.height * .9) return false;
    let opacity = 1;
    for (let e = a; e && e.nodeType === 1; e = e.parentElement) { opacity *= +getComputedStyle(e).opacity; if (opacity < .85) return false; }
    if (getComputedStyle(a).pointerEvents !== 'none') {              // another layer on top of it?
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit && hit !== a && !a.contains(hit)) return false;
    }
    return true;
  }

  function beat(a, times, waitMs) {
    done.add(a);
    const cs = getComputedStyle(a);
    a.style.setProperty('--rb-ink', cs.color); a.style.setProperty('--rb-bg', cs.backgroundColor);
    a.style.setProperty('--rb-n', String(times)); a.style.setProperty('--rb-wait', (waitMs / 1000).toFixed(3) + 's');
    if (parseFloat(cs.paddingLeft) < 6) a.style.setProperty('--rb-pad', '7px');     // bare text link: the fill reaches a little past the words
    const inline = cs.display === 'inline'; if (inline) a.style.display = 'inline-block';
    a.classList.add('reserve-once');
    let over = false;
    const end = () => {
      if (over) return; over = true;
      a.classList.remove('reserve-once');
      for (const p of ['--rb-ink', '--rb-bg', '--rb-n', '--rb-wait', '--rb-pad']) a.style.removeProperty(p);
      if (inline) a.style.removeProperty('display');
      a.removeEventListener('animationend', onEnd);
    };
    const onEnd = e => { if (e.target === a && e.animationName === 'reserve-once') end(); };
    a.addEventListener('animationend', onEnd);
    setTimeout(end, waitMs + times * BEAT_MS + 4000);
  }

  function tick() {
    if (document.hidden) return;
    const intro = introButton(), introByPage = intro ? pageAnimates(intro) : false;
    const links = [...document.querySelectorAll('a[href*="reserve.html"]')].filter(a => !done.has(a) && /reserve/i.test(a.textContent));
    for (const a of links) {
      if (a === intro && introByPage) { done.add(a); continue; }      // the page gives the intro button its own three beats
      if (!onScreen(a)) { seenFor.set(a, 0); continue; }
      const held = (seenFor.get(a) || 0) + TICK; seenFor.set(a, held);
      if (held < 2 * TICK) continue;                                   // steady on screen for a moment first
      if (a === intro) { beat(a, 3, INTRO_DELAY_MS); continue; }
      /* the link in the page's top bar waits three seconds, the others a second and a half, so the visitor has settled first */
      const wait = a.closest('header') ? TOP_WAIT_MS : WAIT_MS;
      beat(a, 1, wait);
    }
  }
  setInterval(tick, TICK);
})();

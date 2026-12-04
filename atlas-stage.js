const HANDOFF_VIEWPORTS=1.5;
const clamp = value => Math.max(0, Math.min(1, value));
const smooth = value => { const t = clamp(value); return t * t * (3 - 2 * t); };

// Scroll distance is a timeline. Every visible scene stays in viewport coordinates.
export function createStage() {
  const root = document.documentElement;
  const controlledStartup = root.hasAttribute('data-site-loading');
  const slide = document.body.dataset.experience === 'official';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const phone = matchMedia('(max-width:760px)');
  const elements = [...document.querySelectorAll('main > section, body > .site-footer')];
  const durations = { top: 1100, story: 220, materials: 1000, inside: 1600, objects: 360, contact: 300 };
  const scenes = elements.map((element, index) => {
    const slot = document.createElement('div');
    slot.className = 'scene-slot'; slot.setAttribute('aria-hidden', 'true');
    const duration = Number(element.dataset.scrollLength) || durations[element.id] || (element.matches('.site-footer') ? 100 : 180);
    slot.style.height = `${duration}svh`;
    element.before(slot); element.classList.add('stage-scene');
    element.dataset.stageActive = 'false';
    return { element, slot, index, start: 0, length: 1, progress: 0, opacity: 0,
      first:element.querySelector('.object-photo, .contact-grid > div, .earnings-copy'),
      last:element.querySelector('.object-copy, #inquiry-form, .earnings-calculator'),
      panels:[...element.querySelectorAll('.object-photo,.object-copy,.contact-grid > div,#inquiry-form,.earnings-copy,.earnings-calculator')] };
  });
  const tail = document.createElement('div');
  tail.className = 'scene-tail'; tail.style.height = '100svh'; tail.setAttribute('aria-hidden', 'true');
  document.body.append(tail);
  root.classList.add('immersive');
  let viewport = innerHeight, active = null, transitionFrame = 0, finishTransition = null;
  let lastY=NaN,lastReduced,lastPhone;
  const style=(element,key,value)=>{if(element.style[key]!==value)element.style[key]=value;};
  const data=(element,key,value)=>{if(element.dataset[key]!==value)element.dataset[key]=value;};
  const inert=(element,value)=>{if(element.inert!==value)element.inert=value;};
  function cancelTransition(){cancelAnimationFrame(transitionFrame);transitionFrame=0;const done=finishTransition;finishTransition=null;done?.(false);}
  function measure() {
    lastY=NaN;
    viewport = tail.getBoundingClientRect().height;
    for (const scene of scenes) { scene.start = scene.slot.offsetTop; scene.length = scene.slot.offsetHeight; }
  }
  function update() {
    // Scene hand-offs slide upward over 1.5 screens of scroll (owner: transitions must visibly move up, not switch).
    const y = scrollY, fade = viewport * HANDOFF_VIEWPORTS;
    if(y===lastY&&lastReduced===reduced.matches&&lastPhone===phone.matches)return;
    lastY=y;lastReduced=reduced.matches;lastPhone=phone.matches;
    let dominant = scenes[0];
    for (const scene of scenes) {
      const enter = scene.index === 0 ? 1 : smooth((y - scene.start + fade / 2) / fade);
      const leave = scene.index === scenes.length - 1 ? 1 : 1 - smooth((y - scene.start - scene.length + fade / 2) / fade);
      scene.opacity = enter * leave;
      const inset = scene.index === 0 ? 0 : fade / 2;
      scene.progress = clamp((y - scene.start - inset) / (scene.length - inset - fade / 2));
      style(scene.element,'opacity',slide?'1':String(scene.opacity));
      // Scroll-driven slide follows the visitor's own scrolling, so only reduced-motion disables it (motion-paused is the film autoplay state).
      if (slide) style(scene.element,'transform',reduced.matches ? 'none' : `translate3d(0,${((1-enter)-(1-leave))*viewport}px,0)`);
      style(scene.element,'visibility',scene.opacity > .001 ? 'visible' : 'hidden');
      data(scene.element,'stageActive',String(scene.opacity > .001));
      data(scene.element,'sceneProgress',scene.progress.toFixed(4));
      if (scene.opacity > dominant.opacity) dominant = scene;
      const second = scene.progress >= .5;
      scene.element.classList.toggle('scene-detail', second);
      if (phone.matches) {
        if (scene.first && scene.last) { inert(scene.first,second);inert(scene.last,!second); }
      } else {
        scene.panels.forEach(el=>inert(el,false));
      }
    }
    for (const scene of scenes) {
      inert(scene.element,scene!==dominant);
      const hidden=String(scene!==dominant);if(scene.element.getAttribute('aria-hidden')!==hidden)scene.element.setAttribute('aria-hidden',hidden);
    }
    if (dominant !== active) {
      // A focused link in a departing scene must not remain in an inert subtree.
      if (active?.element.contains(document.activeElement)) document.activeElement.blur();
      active = dominant;
      document.body.dataset.activeScene = active.element.id || (active.element.matches('footer') ? 'footer' : 'intro');
    }
  }
  function find(element) { return scenes.find(scene => scene.element === element || scene.element.contains(element)); }
  function liveProgress(element) {
    const scene = find(element); if (!scene) return 0;
    const inset = scene.index === 0 ? 0 : viewport * (HANDOFF_VIEWPORTS/2);
    return clamp((scrollY - scene.start - inset) / (scene.length - inset - viewport * (HANDOFF_VIEWPORTS/2)));
  }
  // Home (12-03): a click on Home, and coming back to this page from another page of the site, lands on the end of
  // the intro, with the headline and the reserve button, without playing the intro again. A first visit and a reload
  // still play it.
  const INTRO_END = .25, introSeenKey = 'marvel-intro-seen';
  function navigate(hash, focus = false, introSeen = false) {
    cancelTransition();
    let target; try { target = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { return false; }
    const scene = target && find(target); if (!scene) return false;
    // Stop an autoplaying scene before it can write its old playhead back to scroll.
    document.dispatchEvent(new CustomEvent('stage:navigate', { detail: { hash } }));
    const form = target.matches('form');
    const requested=Number(target.dataset.stageProgress),inset=scene.index===0?0:viewport*(HANDOFF_VIEWPORTS/2);
    const position = introSeen && scene.index === 0 && target.id === 'top'
      ?scene.start+INTRO_END*(scene.length-viewport*(HANDOFF_VIEWPORTS/2))
      :target.hasAttribute('data-stage-progress')&&Number.isFinite(requested)
      ?scene.start+inset+clamp(requested)*(scene.length-inset-viewport*(HANDOFF_VIEWPORTS/2))
      :scene.start + (scene.index ? viewport * (HANDOFF_VIEWPORTS/2) : 0) + (form && innerWidth <= 760 ? scene.length * .58 : 0);
    scrollTo({ top: position, behavior: 'instant' }); update();
    if (focus) {
      const heading = form ? target.querySelector('select,input') : target.querySelector('h1,h2,a') || target;
      if (!heading.matches('a,button,input,select,textarea')) heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    return true;
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (navigate(link.hash, true, true)) {
      event.preventDefault();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
    }
  });
  addEventListener('hashchange', () => navigate(location.hash, false, true));
  addEventListener('resize', () => {
    // Screen rotation and browser zoom change every scroll spacer's height.
    // Keep the current scene and playhead instead of interpreting the old
    // pixel offset as a different section of the website.
    const scene = active, progress = scene?.progress ?? 0;
    cancelTransition(); measure();
    if (scene) {
      const inset = scene.index === 0 ? 0 : viewport * (HANDOFF_VIEWPORTS / 2);
      scrollTo({top:scene.start + inset + progress * (scene.length - inset - viewport * (HANDOFF_VIEWPORTS / 2)),behavior:'instant'});
    }
    update();
  });
  measure();
  if (controlledStartup) {
    // Browser pixel restoration can land on an unrelated stacked section before
    // our timeline exists. Restore the actual scene only after measuring it.
    const navigation = performance.getEntriesByType('navigation')[0]?.type;
    const storageKey = 'marvel-stage:' + location.pathname + location.search;
    let saved = null;
    if (['reload','back_forward'].includes(navigation)) {
      saved = history.state?.marvelStage;
      // Updating history during pagehide is discarded by some browsers on reload.
      try { saved ??= JSON.parse(sessionStorage.getItem(storageKey)); } catch {}
    }
    // 11-25 owner: the intro […]: a reload inside the opening film starts it again from the top
    if (saved?.id === 'top' && Number(saved.progress) <= .25 + 1e-4) saved = null;
    const scene = saved?.hash === location.hash && scenes.find(s => (s.element.id || 'footer') === saved.id);
    if (scene && Number.isFinite(saved.progress)) {
      const inset = scene.index === 0 ? 0 : viewport * HANDOFF_VIEWPORTS / 2;
      scrollTo({top:scene.start + inset + clamp(saved.progress) * (scene.length - inset - viewport * HANDOFF_VIEWPORTS / 2),behavior:'instant'});
    } else if (navigation !== 'reload' && (!location.hash || location.hash === '#top') && (() => { try { return sessionStorage.getItem(introSeenKey) === '1'; } catch { return false; } })()) {
      navigate('#top', false, true);
    } else if (!location.hash || !navigate(location.hash)) {
      scrollTo({top:0,behavior:'instant'});
    }
    update();
    addEventListener('pagehide', () => {
      if (!active) return;
      const state = history.state && typeof history.state === 'object' ? history.state : {};
      const position = {id:active.element.id || 'footer',progress:liveProgress(active.element),hash:location.hash};
      try { sessionStorage.setItem(storageKey,JSON.stringify(position)); sessionStorage.setItem(introSeenKey,'1'); } catch {}
      history.replaceState({...state,marvelStage:position},'');
    });
  } else {
    update();
    if (location.hash) requestAnimationFrame(() => navigate(location.hash));
  }
  addEventListener('pageshow', () => { measure(); update(); });
  return {
    update,
    cancelTransition,
    transitionTo(element,p){
      cancelTransition();const scene=find(element);if(!scene)return Promise.resolve(false);
      const inset=scene.index===0?0:viewport*(HANDOFF_VIEWPORTS/2);
      const end=scene.start+inset+clamp(p)*(scene.length-inset-viewport*(HANDOFF_VIEWPORTS/2));
      if(reduced.matches){scrollTo({top:end,behavior:'instant'});update();return Promise.resolve(true);}
      // 11-28 owner: […]. The slide used to cover the whole gap (18,000 px of the intro's track) in 0.62 s, so it read as a cut.
      // Now it starts one screen before the next section and glides that last screen, both sections in view together.
      // Down: start at the beginning of the 1.5-screen hand-off and glide through it. Up: glide back through the hand-off
      // (the section slides down, the earlier one comes back), then the rest of the gap in one step (the earlier scene is
      // pinned on the same frame there, so nothing visibly jumps).
      let start=scrollY,glideTo=end;const dir=Math.sign(end-start),span=viewport*HANDOFF_VIEWPORTS;
      if(Math.abs(end-start)>span*1.05){if(dir>0){start=end-span;scrollTo({top:start,behavior:'instant'});update();}else glideTo=start-span;}
      const at=performance.now(),duration=1000;
      return new Promise(resolve=>{
        finishTransition=resolve;
        function tick(now){const p=clamp((now-at)/duration),ease=p<.5?4*p*p*p:1-Math.pow(-2*p+2,3)/2;scrollTo({top:start+(glideTo-start)*ease,behavior:'instant'});update();
          if(p<1)transitionFrame=requestAnimationFrame(tick);else{if(glideTo!==end){scrollTo({top:end,behavior:'instant'});update();}transitionFrame=0;finishTransition=null;resolve(true);}}
        transitionFrame=requestAnimationFrame(tick);
      });
    },
    progress: liveProgress,
    seekProgress(element,p,{refresh=false}={}){if(refresh)measure();const scene=find(element);if(!scene)return;const inset=scene.index===0?0:viewport*(HANDOFF_VIEWPORTS/2);scrollTo({top:scene.start+inset+clamp(p)*(scene.length-inset-viewport*(HANDOFF_VIEWPORTS/2)),behavior:'instant'});update();},
    visible: element => (find(element)?.opacity || 0) > .001,
    slot: element => find(element)?.slot || element
  };
}

const portrait = matchMedia('(orientation: portrait)');
const host = document.getElementById('hero-visual');
const pin = host.closest('.platform-pin');
const story = document.getElementById('platform-story');
const footer = pin.querySelector('.hero-base');

// Use layout coordinates so the opening text's opacity and entrance animation cannot move the film.
function topInPin(element) {
  let top = 0;
  for (let node = element; node && node !== pin; node = node.offsetParent) top += node.offsetTop;
  return top;
}

function placeFilm() {
  if (!portrait.matches || !host.clientWidth || !story.offsetHeight) return;
  const top = topInPin(story) + story.offsetHeight + 10;
  const available = Math.max(0, topInPin(footer) - 10 - top);
  if (!available) return;
  const width = Math.min(host.clientWidth, available * 2);
  const height = Math.min(width * .75, available);
  const hostOffset = host.getBoundingClientRect().top - pin.getBoundingClientRect().top;
  const filmTop = top - hostOffset + (available - height) * .42;
  host.style.setProperty('--rig-band-top', filmTop.toFixed(2) + 'px');
  host.style.setProperty('--rig-band-width', width.toFixed(2) + 'px');
  host.style.setProperty('--rig-band-height', height.toFixed(2) + 'px');
}

const observer = new ResizeObserver(placeFilm);
for (const element of [host, story, footer]) observer.observe(element);
portrait.addEventListener('change', placeFilm);
document.fonts.ready.then(placeFilm);
placeFilm();

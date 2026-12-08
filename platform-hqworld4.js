import {createFleetLabelMotion} from './fleet-label-motion.js?v=2-nodip';
import {DELIVERY_END,cargoProgress} from './intro-timing.js?v=1';
import {createRecordedScene} from './recorded-scene-hqworld4.js?v=frozenfix-20261124';
import {createOpeningFilm,filmPose,filmDuration} from './opening-film-hqworld4.js?v=homestill-20261208a';
import {loadFilmSources} from './film-sources-hqworld4.js?v=workday-hd-20261122';
import {createArrivalReveal} from './arrival-reveal.js?v=homestill-20261208a';
import {createScrollMotion} from './scroll-motion.js';
import {setAnimatedTitle,revealDetails} from './editorial-motion.js?v=stable-slides-v1';
const clamp=v=>Math.max(0,Math.min(1,v));
const $=id=>document.getElementById(id);
const text=(id,value)=>{const el=$(id);if(el.textContent!==value)el.textContent=value;};
const colors={charcoal:'#4dd8e8',ivory:'#356b50',burgundy:'#ff7866',midnight:'#d2ed70'};
export async function createPlatform(canvas,{readProgress,writeProgress,isActive,paused}){
 await loadFilmSources();
 const host=canvas.parentElement,reduced=matchMedia('(prefers-reduced-motion: reduce)');
 // Restore the page's opening copy after later chapters without keeping a second version of it.
 const openingCopy={tag:$('platform-tag').textContent,title:$('hero-title').innerHTML,description:$('hero-description').textContent};
 const arrivalReveal=createArrivalReveal({reduced});
 const fleetLabels=createFleetLabelMotion($('capacity-labels'),reduced);
 const livePreview=document.body.dataset.sceneSource!=='accepted-films'&&false /* live authoring is local-only */;
 let recorded,deliveryVisible=false,lastMix='';
 let p=readProgress(),active=isActive(),frame=0,auto=false,autoStarted=false,available=true,playRequest=0,state={},lastCopy='',previousP=p;
 let opening,cargo,livePromise,liveReady=false,liveError=false,liveMode='',openedOnce=false;
 const motion=createScrollMotion(p);
 // Reproject fleet labels during the short intro framing release, including paused seeks.
 host.addEventListener('hero-frame-change',request);
 let playbackTarget=null;
 function pinPlayback(value){p=motion.snap(value);playbackTarget={value,read:readProgress()};request();}
 const film=createOpeningFilm(host,{reduced,enabled:active,onChange(){
  request();
 }});
 async function ensureLive(){
  if(!active)return;
  if(livePromise||liveError)return livePromise;
  livePromise=(async()=>{
   if(!livePreview){
    recorded=await createRecordedScene(canvas,{name:'cargo',maxSeconds:18,onChange:request});
    recorded.draw(cargoProgress(p));liveReady=recorded.ready;request();return;
   }
   const [{createOpening},{createCargoSequence},{prepareScene}]=await Promise.all([import('./opening-scene.js?v=30'),import('./cargo-sequence.js?v=27'),import('./prepare-scene.js?v=2')]);
   opening=await createOpening(canvas,'lift',()=>{},{cinematic:true,transparent:true,deferRender:true});
   cargo=await createCargoSequence(opening.stage,opening.draw(1,false));
   palette();await prepareScene(opening.stage);
   liveReady=true;request();
  })().catch(error=>{liveError=true;$('platform-status').textContent='The trailer film could not load. Refresh to try again.';$('platform-status').hidden=false;console.warn('Live trailer unavailable.',error.message);request();});
  return livePromise;
 }
 function copy(tag,title,description){
  if(tag===lastCopy)return;
  lastCopy=tag;const direction=p<previousP?-1:1;
  $('platform-tag').textContent=tag;$('hero-description').textContent=description;$('hero-description').hidden=!description;
  $('hero-title').innerHTML=title; // Copy stays still; only its content changes at the old phase boundary.
 }
 // Exact old centered contain throughout; no price-card window or late fit/zoom.
 // The opening and delivery share one neutral stage and fixed background treatment.
 let windowKey='',frameWindow=null;
 function measureWindow(){return null;}
 document.fonts?.ready.then(()=>{windowKey='';request();});
 function revealWhen(el,hidden){const entering=el.hidden&&!hidden;el.hidden=hidden;if(entering)revealDetails(el.id==='capacity-labels'?el.querySelectorAll('strong,span'):el.children,{delay:0});}
 function draw(){
  if(p>.25)p=.25;   // 11-27 owner: scrolling down from the intro's end goes to the next section, never into the 16 ft film
  if(recorded){liveReady=recorded.ready;if(recorded.failed&&!liveReady){liveError=true;$('platform-status').textContent='The trailer film could not load. Refresh to try again.';}}
  const continuation=p>.25+1e-6,t=cargoProgress(p),pose=filmPose(clamp(p/.25));
  if(!auto)film.seek(p/.25);
  if(!continuation&&!film.ready)film.ladder?.(p/.25);
  // Keep the approved opening visible at the arrival chapter's exact stop.
  // Switch only once delivery advances and its requested frame is decoded.
  if(recorded){recorded.setFrameWindow?.(measureWindow());recorded.draw(t);}
  if(!continuation)deliveryVisible=false;
  else if(liveReady&&(!recorded||recorded.atTarget))deliveryVisible=true;
  const filmOpacity=liveReady&&deliveryVisible?0:1;film.opacity(filmOpacity);
  arrivalReveal.update({active,progress:p,time:film.presentedTime,failed:film.failed||liveError,ready:film.ready,deliveryVisible,live:livePreview,blocked:document.body.dataset.autoplayBlocked==='true'});
  if(recorded){recorded.setVisible(deliveryVisible||reduced.matches);recorded.video.style.opacity=deliveryVisible||reduced.matches?'1':'0';}
  host.classList.toggle('film-ready',film.ready&&!reduced.matches);
  // The opening can autoplay to .25. Fetch the cargo film only when the
  // visitor enters its chapter or explicitly starts it. A failed opening
  // keeps its poster instead of downloading another large movie as fallback.
  if(active&&(continuation||reduced.matches))ensureLive();
  const openingError=!continuation&&film.failed&&!film.hasLadder;   // 11-24: with the stills ladder the intro still moves: no error banner
  $('platform-status').hidden=!openingError&&!liveError&&(!continuation||liveReady);
  if(openingError)$('platform-status').textContent='The opening film could not load. Use Play to retry.';
  if(!liveError&&!liveReady&&continuation)$('platform-status').textContent='Loading the trailer film';
  const mix=`${!livePreview?100:film.ready&&!reduced.matches?filmOpacity*100:0}%`;if(mix!==lastMix){lastMix=mix;document.body.style.setProperty('--opening-mix',mix);}
  host.closest('.pin').classList.toggle('is-comparing',continuation&&deliveryVisible);
  host.closest('.pin').classList.toggle('is-focused',false); // Rear/interior phases are outside this 18-second cut.
  host.closest('.pin').classList.toggle('is-opening',!continuation);
  if(continuation&&!liveReady){film.seek(1);state={loading:true};return;}
  if(!continuation){
   if(liveReady&&(filmOpacity<1||!film.ready||reduced.matches)){
    if(recorded)state=recorded.draw(0);
    else{if(liveMode!=='opening')cargo.reset();state=opening.draw(reduced.matches?1:pose);}
    // Recorded films: the poster stays until the opening has a decodable frame (phones that refused autoplay).
    liveMode='opening';if(!recorded||reduced.matches||film.ready)host.classList.add('scene-ready');
   }
   copy(openingCopy.tag,openingCopy.title,openingCopy.description);
   $('platform-story').style.opacity='1';
   fleetLabels.update({inFleet:false,frameReady:false});$('capacity-summary').hidden=true;
  }else{
   opening?.draw(1,false);
   const progress=t;
   state=recorded?recorded.draw(progress):cargo.draw(progress*(540/1079),canvas.clientWidth,canvas.clientHeight);liveMode='cargo';host.classList.add('scene-ready');
   if(t<11.52/18)copy('THE 16 FT MODEL · SHORTER LENGTH','Same factory.<br><em>Shorter trailer.</em>','');
   else copy('TWO SIZES · ONE FACTORY','Choose by<br><em>what you haul.</em>','');
   $('platform-story').style.opacity='1';
   host.closest('.pin').dataset.deliveryPhase=t<11.52/18?'arrival':'fleet';
   const nativeLabels=recorded?.video.dataset.timelinePlaying==='true'&&!recorded.video.seeking&&recorded.video.readyState>=2;
   const labels=state.labels||[],frameReady=labels.length===2&&deliveryVisible&&(!recorded||recorded.atTarget||nativeLabels);
   fleetLabels.update({inFleet:state.split>=.98&&deliveryVisible,frameReady});
   // Hold the last decoded projection during seeks so labels do not jump ahead of the film.
   const hostBox=host.getBoundingClientRect(),pinBox=host.closest('.pin').getBoundingClientRect();
   const sx=hostBox.width/(host.offsetWidth||hostBox.width),sy=hostBox.height/(host.offsetHeight||hostBox.height);
   // The projected anchor is at the roof centre. Leave room for the near
   // roof edge in this elevated camera view, scaled with the film on resize.
   const labelGap=12+60*(recorded?.framing?.scale??1)*sy;
   for(const label of frameReady?labels:[]){
    const el=$('capacity-'+label.id);if(!el)continue;
    el.style.left=`${hostBox.left-pinBox.left+label.x*sx}px`;
    el.style.top=`${hostBox.top-pinBox.top+label.y*sy-labelGap}px`;
   }
   $('capacity-summary').hidden=true;
   $('cargo-loadout').textContent='ZERO-TURN · PUSH MOWER · 3 WEED TRIMMERS';
  }
  text('hero-count',continuation&&t>=15/18?'02 / 02':'01 / 02');
  text('hero-step',continuation?(t>=14.4/18?'TWO SIZES · ONE FACTORY':'THE 16 FT ARRIVES'):'THE 20 FT ARRIVES');
  text('platform-invitation','SCROLL TO EXPLORE ↓');
  previousP=p;
 }
 function tick(time){frame=0;
  if(auto&&active&&!document.hidden){
   if(film.failed)stop();
   // A seek to the end also reports ended; only playback that really started may advance the page.
   else if(film.playing||(autoStarted&&film.ended)){p=film.ended?.25:Math.min(.25,film.time/(film.duration||filmDuration)*.25);writeProgress(p);if(p>=.25)stop();}
  }
  if(!auto&&active){const next=readProgress();if(playbackTarget&&Math.abs(next-playbackTarget.read)<1e-8)p=motion.snap(playbackTarget.value);else{playbackTarget=null;p=motion.step(next,time,paused||reduced.matches);}}
  if(active)draw();if((auto||motion.moving)&&active&&!frame)frame=requestAnimationFrame(tick);
 }
 function request(){if(available&&!frame)frame=requestAnimationFrame(tick);}
 function stop(){if(auto)motion.snap(p);auto=false;autoStarted=false;playRequest++;film.pause();}
 async function start(){if(document.body.dataset.scrollOnly==='true'||auto||paused||reduced.matches||!active||p>=.25)return;openedOnce=true;auto=true;const current=++playRequest;film.seek(p/.25);request();const played=await film.play();if(current!==playRequest)return;if(!played)auto=false;else autoStarted=true;request();}
 function manual(){stop();request();}
 document.addEventListener('stage:navigate',manual);
 // With beat scrolling (body[data-beat-scroll]) the stepper owns wheel, touch and keys; navigation still stops it.
 const input=()=>{if(!document.body.dataset.beatScroll)manual();};
 addEventListener('wheel',input,{passive:true});addEventListener('touchstart',input,{passive:true});
 // iOS paints seeked frames only after a user gesture has played the element once (and Low Power Mode
 // loads nothing before that): unlock each film on the first touch so scroll-scrubbing shows frames.
 const unlocked=new WeakSet();
 function unlock(video){if(!video||unlocked.has(video)||video.dataset.timelinePlaying||!video.paused)return;unlocked.add(video);const played=video.play();video.pause();played?.catch?.(()=>{});}
 addEventListener('touchend',()=>{unlock(film.video);unlock(recorded?.video);request();},{passive:true});
 addEventListener('keydown',e=>{if(['ArrowDown','ArrowUp','PageDown','PageUp','Home','End','Space'].includes(e.code))input();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
 addEventListener('resize',()=>{windowKey='';opening?.resize(false);recorded?.resize();const resume=auto;if(film.resize()&&resume){stop();start();}request();});
 function palette(){const name=document.documentElement.dataset.palette;opening?.setPalette(name,false);cargo?.setPalette(colors[name]||colors.charcoal);request();}
 const api={async preparePlayback({progress=readProgress(),signal,reverse=false}={}){
  stop();
  // The final scroll interval holds the delivery frame. Play there replays the intro.
  if(!reverse&&progress>=.25-1e-6){progress=0;writeProgress(0);}   // 11-27: the hero ends with the intro; Play there replays it
  pinPlayback(progress);
  // Scrolling back plays each film's reversed copy (scene-playback.js); at the hand-off frame the
  // rewind continues in the opening film. Without a copy the caller seeks frame by frame instead.
  if(reverse?p<=.25+1e-6:p<.25){
   const rewind=reverse?film.rewind:null;if(reverse&&!rewind)return null;
   film.retry();film.seek(Math.min(1,p/.25));draw();
   return {video:film.video,start:0,end:.25,duration:film.duration||filmDuration,...(rewind?{reverse:true,rewindStart:rewind.start}:{})};
  }
  await ensureLive();if(!recorded)return null;
  await recorded.retry();if(signal?.aborted)return null;liveError=recorded.failed;
  const rewind=reverse?recorded.rewind:null;if(reverse&&!rewind)return null;
  recorded.draw(cargoProgress(p));draw();
  return {video:recorded.video,start:.25,end:DELIVERY_END,duration:recorded.duration,terminal:true,...(rewind?{reverse:true,rewindStart:rewind.start}:{})};
 },canRewind:()=>p>.25+1e-6?!!recorded?.rewind:!!film.rewind,setPlaybackProgress:pinPlayback,setProgress(){request();},setActive(value){const entering=value&&!active;if(entering)p=motion.snap(readProgress());active=value;film.setActive(value);recorded?.setActive(value);if(!active){stop();arrivalReveal.clear();document.body.style.setProperty('--opening-mix','0%');}request();if(entering&&!openedOnce&&p<.01)start();},setPaused(value){const wasPaused=paused;paused=value;if(value)stop();else if(wasPaused)start();request();},setPalette:palette,inspect:()=>({...state,playback:livePreview?'live':'recorded',webgl:livePreview,ready:liveReady,liveReady,liveLoading:!!livePromise&&!liveReady&&!liveError,p,targetProgress:readProgress(),cargoProgress:state.p,auto,arrivalQuiet:arrivalReveal.quiet,continuation:p>.25+1e-6,...cargo?.inspect(),film:{ready:film.ready,failed:film.failed,playing:film.playing,time:film.time,kind:film.kind,opacity:Number(film.video.style.opacity)}})};
 window.__platform={state:api.inspect,seek(value){stop();p=motion.snap(clamp(value));writeProgress(p);api.setProgress(p);}};
 palette();request();
 const review=new URLSearchParams(location.search);
 if(review.get('review')==='bay'){
  const url=new URL(location.href);url.searchParams.delete('review');history.replaceState(null,'',url);
  window.__platform.seek(0);
 }
 else if(review.has('live-preview')&&review.has('progress')){const at=Number(review.get('progress'));if(Number.isFinite(at))window.__platform.seek(at);}
 else if(p<.01)start();
 if(reduced.matches||p>.25)ensureLive();
 return api;
}

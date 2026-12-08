// Owner direction: keep the headline visible throughout the introduction.
// The final camera framing still settles only after the pickup clears the view.
// Owner 11-25 (launch intro): the menu, headline, copy, buttons and availability line appear only after the first
// 2 seconds of the film, then stay. A film that has not started 4 s after load (slow network, blocked autoplay) does not
// hold the page back.
// Owner 12-01: […] -> the menu waits for the hit too (was 2 s).
// The hit is frame 282 of the film = 4.70 s (void_post.py prints it: TIMELINE hit_s; 12-01 slower smoke + later launch); change both numbers together if the film's hit moves.
export const arrivalRevealTime=3.82;
// Owner 11-27: […] takes the place of the second MARVEL LABS logo (wide screens): the
// headline lights up with a sweep once the camera has swung round to the parked rig, where that logo used to appear.
export const headlineRevealTime=3.95;   // 12-01: just after the hit (4.70 s), as its flash clears. Before: 4.2 (11-28 owner: […])
const HEADLINE_MAX_WAIT_MS=12000;
const SLOW_START_MS=4000;
const framingSettleTime=9.1;
// Owner 11-28: […]. Once the film has played
// past a reveal point, going back before it (the film rewinding as you scroll up, or Play replaying it from the start)
// fades that text out again, and it comes back at the same moment as on the first play: the headline, copy and buttons
// at 4.6 s (wide screens), the menu at 2 s. A film that has never reached a point (slow start) never hides text again.
export function createArrivalReveal({reduced}){
 const root=document.documentElement;
 const host=document.getElementById('hero-visual');
 const editing=new URLSearchParams(location.search).has('edit');
 const overlays=[...document.querySelectorAll('.masthead,#mobile-menu,#platform-story,.hero-base,#capacity-labels,#capacity-summary,#platform-status')];
 let quiet=null,lastScale='',revealed=document.documentElement.dataset.introSeen==='1',fadeTimer=0,hideTimer=0,passedReveal=false,passedHeadline=false;
 function fadeOut(){root.classList.add('arrival-hiding');clearTimeout(hideTimer);hideTimer=setTimeout(()=>root.classList.remove('arrival-hiding'),700);}const loadedAt=performance.now();
 function show(value,rewound=false){
  if(value===quiet)return;
  const fading=quiet===true&&!value;quiet=value;
  if(value&&rewound)fadeOut();else if(fading)root.classList.remove('arrival-hiding');
  root.classList.toggle('arrival-quiet',value);
  // the reveal fades in (the hidden state has no transition)
  if(fading){root.classList.add('arrival-fading');clearTimeout(fadeTimer);fadeTimer=setTimeout(()=>root.classList.remove('arrival-fading'),1300);}
  for(const el of overlays){
   if(value&&el.contains(document.activeElement))document.activeElement.blur();
   el.inert=value;
  }
 }
 const wide=matchMedia('(min-width:761px) and (orientation:landscape)');
 let headlineShown=false,holding=root.classList.contains('arrival-headline-wait'),sweepTimer=0;
 function holdHeadline(value,sweep,rewound=false){
  if(value===holding)return;
  const lighting=holding&&!value&&sweep;holding=value;
  if(value){clearTimeout(sweepTimer);root.classList.remove('arrival-headline-sweep');if(rewound)fadeOut();}
  root.classList.toggle('arrival-headline-wait',value);
  if(lighting){root.classList.remove('arrival-hiding');root.classList.add('arrival-headline-sweep');clearTimeout(sweepTimer);sweepTimer=setTimeout(()=>root.classList.remove('arrival-headline-sweep'),2600);}
 }
 let lastArgs=null;
 const api={
  update(args){lastArgs=args;const {active,progress,time=0,failed=false,ready=false,deliveryVisible=false,live=false,blocked=false}=args;
   const seconds=Math.max(0,Math.min(10,progress*40));
   // A phone that refused autoplay shows the poster with the headline and the tap-to-play pill, not a bare poster.
   // Owner 10-24: the headline never hides while the film loads. Hiding it until the film was ready made it flicker on a
   // first visit (painted by the HTML, hidden by the script, faded back); the poster under it is the film's first frame.
   // 11-28 owner: […] - a film that is loaded but not playing (a background tab,
   // a paused film) is not a slow start: only a film that has not loaded, while the visitor is looking, releases the text
   const filmVideo=[...document.querySelectorAll('#hero-visual video')].find(v=>v.currentSrc);
   const slow=!ready&&!(filmVideo&&filmVideo.readyState>=2)&&document.visibilityState==='visible'&&performance.now()-loadedAt>SLOW_START_MS;
   const waiting=!revealed&&!blocked&&!slow&&arrivalRevealTime>0&&(seconds<arrivalRevealTime||(!live&&!deliveryVisible&&(!ready||time<arrivalRevealTime)));
   if(!waiting)revealed=true;
   const filmShown=ready&&!live&&!deliveryVisible&&!blocked;
   if(filmShown&&time>=arrivalRevealTime)passedReveal=true;
   if(filmShown&&time>=headlineRevealTime)passedHeadline=true;
   const rewound=!waiting&&passedReveal&&filmShown&&time<arrivalRevealTime;
   show(active&&!editing&&!reduced.matches&&!failed&&(waiting||rewound),rewound);
   const opening=progress<=.25+1e-6&&!deliveryVisible;
   // only CONTINUES the hold the page started with (index.html head script: a visit that opens on the intro)
   const hold=holding&&!headlineShown&&!editing&&!reduced.matches&&!failed&&!blocked&&!slow&&opening
    &&(!ready||time<headlineRevealTime);   // 11-28 owner: […] - no 12 s timer; only the film reaching the point (or a failed/blocked/never-ready film) shows them
   if(!hold)headlineShown=true;
   const rehold=!hold&&headlineShown&&passedHeadline&&active&&!editing&&!reduced.matches&&!failed&&filmShown&&opening
    &&time<headlineRevealTime;
   holdHeadline(hold||rehold,opening&&ready,rehold);
   // Fill the screen during the approach, then ease into the exact cargo-film
   // framing. At the handoff both films still use the identical projection.
   const aspect=(host?.clientWidth||innerWidth)/(host?.clientHeight||innerHeight),filmAspect=innerWidth<=760?.5:1.6;
   const fill=Math.max(aspect/filmAspect,filmAspect/aspect);
   const t=Math.max(0,Math.min(1,(seconds-framingSettleTime)/(10-framingSettleTime)));
   const settle=t*t*(3-2*t);
   // On the film's own container and only when it changes: a page-wide variable restyled the whole page every frame.
   const scale=String(editing||reduced.matches?1:Math.round((1+(fill-1)*(1-settle))*10000)/10000);
   if(scale!==lastScale){lastScale=scale;(host||root).style.setProperty('--arrival-film-scale',scale);}
  },
  clear(){show(false);headlineShown=true;holdHeadline(false,false);},
  get quiet(){return quiet;}
 };
 // a stalled first load must not leave the page blank: re-check once the slow-start allowance has passed
 setTimeout(()=>{if(lastArgs&&quiet)api.update(lastArgs);},SLOW_START_MS+50);
 setTimeout(()=>{if(lastArgs&&holding)api.update(lastArgs);},HEADLINE_MAX_WAIT_MS+50);
 // 11-28 owner (a 975x1048 window = portrait layout): the text waits for the film on every screen shape, not only wide ones
 if(editing||reduced.matches)holdHeadline(false,false);
 return api;
}

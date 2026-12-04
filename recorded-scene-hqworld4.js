import {selectVideoFile,isStillOnly} from './video-delivery.js?v=frozenfix-20261124';
// Recorded once by scripts/record-site-films.py. Visitors decode video;
// no geometry, texture uploads, shader compilation or WebGL context is needed.
import {loadFilmSources,sceneFilmSource,introFilmKind} from './film-sources-hqworld4.js?v=workday-hd-20261122';
import {filmFraming,placeFilm} from './film-framing-hqworld4.js?v=scene-recovery-20261109b';
const clamp=v=>Math.max(0,Math.min(1,v));
// Yard outlines found on the film itself (timeline vision.track, qa-tools yard_scope.py): one reference frame, and for
// every third frame of the aerial yard shots the homography that carries the reference GROUND to that frame, the boxes
// of the things that stand on it (trees, shrubs, mailbox post), the point on the trailer roof, and the outline of the
// trailer and pickup in front of the turf. Between samples everything is interpolated, never across a cut; a frame
// outside the tracked shots has no outlines at all.
function yardTrack(track,frame){
 const index=track.segments.findIndex(s=>frame>=s.start-.5&&frame<=s.end+.5);if(index<0)return null;
 const seg=track.segments[index],f=Math.max(seg.start,Math.min(seg.end,frame));let i=0;while(i<seg.frames.length-2&&seg.frames[i+1]<=f)i++;
 const j=Math.min(i+1,seg.frames.length-1),span=seg.frames[j]-seg.frames[i],k=span?(f-seg.frames[i])/span:0;
 const mix=(a,b)=>a.map((v,n)=>v+(b[n]-v)*k),H=mix(seg.H[i],seg.H[j]);
 return {ground:v=>{const w=H[6]*v.x+H[7]*v.y+1;return {...v,x:(H[0]*v.x+H[1]*v.y+H[2])/w,y:(H[3]*v.x+H[4]*v.y+H[5])/w};},
  box:id=>{const b=track.boxes[id]?.[index];if(!b)return null;const [x,y,width,height]=mix(b[i],b[j]);return {x,y,width,height};},
  origin:()=>{const [x,y]=mix(seg.origin[i],seg.origin[j]);return {x,y};},cover:seg.cover[k<.5?i:j]};
}
const boundsOf=points=>{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const v of points){if(v.x<x0)x0=v.x;if(v.y<y0)y0=v.y;if(v.x>x1)x1=v.x;if(v.y>y1)y1=v.y;}return {x:x0,y:y0,width:x1-x0,height:y1-y0};};
// 10-30 owner: the drive-by auto quote must […]: the box draws itself, the measurements
// count up, the estimate comes last. Each house gets a scan clock that is a pure function of the film frame (scrubbing
// back undraws it): it starts when the house's box is first well framed, houses are read one at a time in route order,
// and it runs for 48-96 frames or until the house leaves the frame. Built once per film from the timeline's samples
// (route.properties[].box from render-town-prefix-v6.py house_boxes; a film without boxes uses the property point).
function routeScanSchedule(data){
 const W=data.width,H=data.height,fr=f=>f/Math.max(1,(data.frames||2)-1),MIN=fr(48),MAX=fr(96),OVERLAP=.35;
 const order=(data.route?.houses||[]).map(h=>h.id),seen={};
 for(const s of data.samples||[]){
  const r=s.route;if(!r?.active)continue;
  for(const p of r.properties||[]){
   if(!order.includes(p.id))order.push(p.id);
   const b=p.box,inView=b?(p.boxInView??p.inView):p.inView;if(!inView)continue;
   const w=seen[p.id]??={first:s.p,enter:null,exit:null};
   let good;
   if(b){const bw=b.x1-b.x0,bh=b.y1-b.y0,vw=Math.min(W,b.x1)-Math.max(0,b.x0),vh=Math.min(H,b.y1)-Math.max(0,b.y0);
    // well framed: not blown up by the projection (the house beside the camera), a readable size, at most a third past an edge
    good=bw>0&&bh>0&&bw<=1.6*W&&bh<=1.6*H&&vw>=.12*W&&vh>=.06*H&&vw*vh<=.6*W*H&&b.x0>=-.35*bw&&b.x1<=W+.35*bw;}
   else good=p.x>.06*W&&p.x<.94*W&&p.y>.1*H&&p.y<.9*H;
   if(good){w.enter??=s.p;w.exit=s.p;}
  }
 }
 const out={};let prev=null;
 order.forEach((id,i)=>{
  const w=seen[id];if(!w||w.enter==null)return;   // never readable in this film (passed too close): no scan, no box
  const start=prev?Math.max(w.enter,prev.end-OVERLAP*(prev.end-prev.start)):w.enter;
  const end=start+Math.max(MIN,Math.min(MAX,w.exit-start));
  out[id]=prev={order:i,start,end};
 });
 return out;
}
const mix=(a,b,t)=>a+(b-a)*t;
export function interpolateRecordedState(a,b,t){
 if(typeof a==='number'&&typeof b==='number')return mix(a,b,t);
 if(Array.isArray(a)||Array.isArray(b)){
  // Label collections appear/disappear at chapter boundaries. Different-sized
  // arrays must stay arrays instead of falling through to object interpolation.
  if(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length)return a.map((v,i)=>interpolateRecordedState(v,b[i],t));
  return t<.5?a:b;
 }
 if(a&&b&&typeof a==='object'&&typeof b==='object')return Object.fromEntries(Object.keys(a).map(k=>[k,interpolateRecordedState(a[k],b[k],t)]));
 return t<.5?a:b;
}

export async function createRecordedScene(canvas,{name,onChange=()=>{},maxSeconds=Infinity}){
 await loadFilmSources();
 let filmSource=sceneFilmSource(name),revision=filmSource.revision;
 const host=canvas.parentElement,video=document.createElement('video'),still=new Image();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 video.className='recorded-scene';video.muted=video.defaultMuted=true;video.playsInline=true;video.preload='metadata';video.disablePictureInPicture=true;video.tabIndex=-1;video.setAttribute('aria-hidden','true');
 still.className='recorded-scene recorded-still';still.alt='';still.setAttribute('aria-hidden','true');
 host.append(video,still);canvas.style.visibility='hidden';
 let metadata,kind='',wanted=0,enabled=true,visible=true,shown=false,failed=false,loading=0,frame=0,lastSeek=0,networkRetries=0,retryTimer;
 let visionBase=null,visionOf=null;   // the timeline's vision block without its (large) track, split once per timeline
 let mediaURL='',generation=0,controller,stillFile='',pendingStill='',lastPresentedTime=0,rewindRest=0,restTimer=0,phonePush;
 const REWIND_REST_MS=450,PHONE_PUSH_HOLD=1.4,PHONE_PUSH_END=3.3;   // seconds of the two-trailer film
 // Cover fit + optional push-in (film-framing.js). The video and still are placed with the same transform the
 // overlays are projected with, so labels, callouts and leaders stay on their objects at any aspect ratio.
 let framing=filmFraming('','',null),frameWindow=null,placed='',lastPlace=null;
 let routeScan={};   // 10-30: per-house scan clocks for the drive-by (routeScanSchedule)
 // popout.css --hold-zoom is the single switch for every push-in: its value caps the zoom (1 = plain cover).
 function capFraming(){const cap=parseFloat(getComputedStyle(host).getPropertyValue('--hold-zoom'));if(Number.isFinite(cap)&&cap>=1)framing={...framing,maxZoom:Math.min(framing.maxZoom,cap)};}
 function place(w,h,time,state){
  let window=frameWindow;
  const pin=host.closest('.pin');
  const phonePortrait=w<=1100&&h>w;
  let viewportFraming=name==='field'&&w>h&&w<=1000&&h<=540?{...framing,fit:'contain'}:framing;
  if(name==='field'&&pin?.dataset.presentation==='fullscreen'){
   viewportFraming={...framing,fit:undefined,position:[.5,.5],minZoom:1,maxZoom:1,keys:[]};
   window=null;
   // The source is a landscape camera even in its mobile encode. Preserve
   // the whole shot on portrait screens: a fullscreen cover crop discards
   // the chute, operator and yard. Overlays use this same fitted rectangle.
   if(phonePortrait)viewportFraming.fit='contain';
  }
  if(viewportFraming.fit==='contain'&&pin){
   pin.dataset.filmFit='contain';
   const origin=host.getBoundingClientRect().top,copy=pin.querySelector('.tour-copy');
   let top=Math.max(100,(copy?.getBoundingClientRect().bottom||origin)-origin+18),bottom=h-80;
   const summary=pin.querySelector('#vision-summary');
   if(summary&&!summary.hidden){
    bottom=phonePortrait?bottom-summary.getBoundingClientRect().height-16:Math.min(bottom,summary.getBoundingClientRect().top-origin-14);
    const feed=pin.querySelector('.vision-feed');if(feed)top=Math.max(top,feed.getBoundingClientRect().bottom-origin+14);
   }
   if(w>h&&h<=540){
    // A phone rotated sideways keeps its existing film. Put that contained
    // view beside the copy instead of squeezing it below a tall text panel.
    const box=copy?.getBoundingClientRect(),hostBox=host.getBoundingClientRect();
    const left=Math.min(w*.52,(box?.right??w*.4)-hostBox.left+18);
    const header=document.querySelector('.masthead')?.getBoundingClientRect();
    window={x0:left,y0:Math.max(72,(header?.bottom??60)-origin+12),x1:w-16,y1:h-46};
   }else {
    // On phones keep the complete frame immediately below the text. The
    // yard labels share this placement, so their measurements stay attached.
    if(phonePortrait)bottom=Math.min(bottom,top+w*metadata.height/metadata.width);
    window={x0:0,y0:top,x1:w,y1:Math.max(top+1,bottom)};
   }
  }else if(pin)delete pin.dataset.filmFit;
  const fullField=name==='field'&&pin?.dataset.presentation==='fullscreen';
  // Contained framing already measures its window below the page copy.
  // Adding the header offset again would push the film into its controls.
  const viewportTop=fullField&&viewportFraming.fit!=='contain'?Math.max(0,(document.querySelector('.masthead')?.getBoundingClientRect().bottom||0)-host.getBoundingClientRect().top):0;
  const f=placeFilm(w,Math.max(1,h-viewportTop),metadata.width,metadata.height,viewportFraming,time,window);f.dy+=viewportTop;
  // Upright phones (mobile-layout.css --phone-trailer-zoom): the opening film ends enlarged and drawn from its
  // left edge so the trailer sits in the middle. This film starts with that same trailer in that same place and
  // eases back to plain cover while its camera pulls away and brings the trailer to the centre by itself.
  if(name==='cargo'&&phonePortrait&&pin&&!f.media&&viewportFraming.fit!=='contain'){
   phonePush??=parseFloat(getComputedStyle(pin).getPropertyValue('--phone-trailer-zoom'))||1;
   if(phonePush>1&&time<PHONE_PUSH_END){
    const x=clamp((time-PHONE_PUSH_HOLD)/(PHONE_PUSH_END-PHONE_PUSH_HOLD)),k=1-x*x*(3-2*x),zoom=1+(phonePush-1)*k,scale=f.cover*zoom;
    f.zoom=zoom;f.scale=scale;f.dx=(w-metadata.width*scale)/2*(1-k);f.dy=(h-metadata.height*scale)/2;
   }
  }
  lastPlace=f;
  if(fullField)pin.style.setProperty('--workday-film-top',`${viewportTop}px`);
  if(phonePortrait&&pin&&viewportFraming.fit==='contain')pin.style.setProperty('--mobile-film-bottom',`${f.dy+metadata.height*f.scale}px`);
  const key=[w,h,f.cover,f.zoom,f.dx,f.dy].map(v=>v.toFixed(3)).join();
  if(key!==placed){placed=key;const width=`${metadata.width*f.cover}px`,height=`${metadata.height*f.cover}px`,transform=`translate3d(${f.dx}px,${f.dy}px,0) scale(${f.zoom})`;
   // Lay out phone media at its final pixel size. An oversized still can be
   // clamped by the global image max-width before it is scaled, leaving a
   // narrow strip while overlays span the full frame (seen in WebKit fallback).
   // Video, stills and overlays now use the same final dimensions.
   const media=f.media||(viewportFraming.fit==='contain'&&(phonePortrait||(w<=1000&&h<=540))?
    {left:f.dx,top:f.dy,width:metadata.width*f.scale,height:metadata.height*f.scale}:null);
   for(const el of [video,still])Object.assign(el.style,media?{left:media.left+'px',top:media.top+'px',right:'auto',bottom:'auto',width:media.width+'px',height:media.height+'px',transformOrigin:'0 0',transform:'none'}:{left:'0',top:'0',right:'auto',bottom:'auto',width,height,transformOrigin:'0 0',transform});
   // Zoomed out below cover (film-framing.js minZoom): feather the film's edges into the page, in proportion.
   const feather=f.feather===false?0:Math.max(0,Math.min(14,(1-f.zoom)*70));host.style.setProperty('--film-feather',feather.toFixed(2)+'%');host.classList.toggle('film-contained',f.feather!==false&&f.zoom<.999);}
  return f;
 }
 function unplace(){placed='';lastPlace=null;host.classList.remove('film-contained');for(const el of [video,still])for(const k of ['left','top','right','bottom','width','height','transformOrigin','transform'])el.style[k]='';}
 const changed=()=>onChange();
 const matches=()=>metadata&&Math.abs(filmTime(video.currentTime)-targetTime())<.075;
 const playbackDuration=()=>metadata?Math.min(maxSeconds,(metadata.playbackDuration??metadata.duration)-1/metadata.fps):0;
 // Map the visible cut back to the original sample timeline, including a
 // shorter editorial endpoint within an already trimmed movie.
 const sourceProgress=()=>metadata?wanted*playbackDuration()*metadata.fps/(metadata.frames-1):0;
 const targetTime=()=>metadata?Math.min(wanted*playbackDuration(),Math.max(0,video.duration-.001)):0;
 // A film may store its frames a second time in reverse order after its end (timeline `rewind`), which
 // scene-playback.js plays when the visitor scrolls back. A time in that half shows the frame of this
 // film time. At rest the ordinary seek below returns to the full-quality frame of the film itself.
 const rewind=()=>metadata?.rewind?.start>0&&video.duration>=metadata.rewind.start*2-.5?metadata.rewind:null;
 const filmTime=t=>{const r=rewind();return r&&t>=r.start-1e-4?Math.max(0,r.start-1/metadata.fps-(t-r.start)):t;};
 const usingStill=()=>isStillOnly(reduced.matches,navigator.connection)||failed;
 const presentingStill=()=>usingStill()||(!shown&&!!stillFile);
 const hasPresentation=()=>shown||!!stillFile;
 const chapterStill=()=>metadata?.stills?.findLast(s=>sourceProgress()>=s.start)||metadata?.stills?.[0];
 function updateVisibility(){const showVideo=visible&&shown&&!usingStill(),showStill=visible&&!!stillFile&&!showVideo;video.style.visibility=showVideo?'visible':'hidden';still.style.visibility=showStill?'visible':'hidden';host.dataset.filmFrame=showVideo?'video':showStill?'still':'loading';}
 function requestSeek(){if(enabled&&video.paused&&!video.dataset.timelinePlaying&&!frame)frame=requestAnimationFrame(seek);}
 function seek(){
  frame=0;if(!metadata||!enabled||!video.paused||video.dataset.timelinePlaying)return;
  if(usingStill()){loadStill();return;}
  // A decoded chapter image remains visible while a video is blocked or loading.
  if((name==='field'||name==='cargo')&&!shown)loadStill();   // 11-24: cargo too (a still every 2 s of its film)
  if(video.readyState<1||video.seeking)return;
  const target=targetTime();
  if(video.readyState>=2&&Math.abs(video.currentTime-target)<1/(metadata.fps*2)){rewindRest=0;if(!shown){shown=true;updateVisibility();changed();}return;}
  const now=performance.now();
  // Stopped on a frame of the reversed copy. Hold it for a moment, so more scrolling back
  // resumes at once without a seek, then return to the film's own full-quality frame.
  if(rewind()&&video.currentTime>=metadata.rewind.start-1e-4&&video.readyState>=2&&Math.abs(filmTime(video.currentTime)-target)<.06){
   rewindRest||=now;
   if(now-rewindRest<REWIND_REST_MS){clearTimeout(restTimer);restTimer=setTimeout(requestSeek,REWIND_REST_MS-(now-rewindRest)+12);return;}
  }
  rewindRest=0;
  if(now-lastSeek<1000/30){requestSeek();return;}
  let seekable=false;
  for(let i=0;i<video.seekable.length;i++)if(target>=video.seekable.start(i)&&target<=video.seekable.end(i)+.04)seekable=true;
  // Seeking an unbuffered frame lets the browser request the needed byte range.
  if(!seekable&&video.networkState===video.NETWORK_NO_SOURCE)return;
  lastSeek=now;lastPresentedTime=filmTime(video.currentTime);video.currentTime=target||.001;
 }
 async function loadStill(){
  const chapter=chapterStill();if(!chapter||chapter.file===stillFile||chapter.file===pendingStill)return;
  const file=chapter.file,current=generation;pendingStill=file;
  const image=new Image();image.src=`${filmSource.base}/${file}?v=${revision}`;
  try{await image.decode();if(current!==generation||file!==chapterStill()?.file)return;still.src=image.src;stillFile=file;updateVisibility();changed();}
  catch{if(current===generation)changed();}
  finally{if(pendingStill===file)pendingStill='';}
 }
 async function source(){
  const portraitField=name==='field'&&innerWidth<=1024&&innerHeight>innerWidth;
  // A staged desktop/phone rollout pins the initial complete movie AND its
  // metadata. Resizing may change fit, but never the navigation's timeline.
  const next=name==='cargo'?introFilmKind():filmSource.kind??(innerWidth<=760||portraitField?'mobile':'desktop');
  if(next===kind)return;kind=next;filmSource=sceneFilmSource(name,kind);revision=filmSource.revision;const current=++generation;unplace();
  clearTimeout(retryTimer);networkRetries=0;
  controller?.abort();controller=new AbortController();loading++;shown=false;failed=false;metadata=null;stillFile=pendingStill='';updateVisibility();
  const base=`${filmSource.base}/${kind}`;
  const mediaFile=filmSource.videoFile?selectVideoFile(filmSource,kind,navigator.connection):
   document.body.dataset.filmVariant?`${kind}-${document.body.dataset.filmVariant}.mp4`:`${kind}.mp4`;
  mediaURL=`${filmSource.mediaBase||filmSource.base}/${mediaFile}?v=${revision}`;
  video.dataset.filmQuality=filmSource.quality||'original';
  // A deep link waits for its actual frame, never an unrelated first-frame still.
  video.removeAttribute('poster');video.pause();
  if(isStillOnly(reduced.matches,navigator.connection))video.removeAttribute('src');else video.src=mediaURL;
  video.load();
  try{const response=await fetch(`${base}.json?v=${revision}`,{signal:controller.signal});if(!response.ok)throw Error('Film timeline unavailable');const data=await response.json();if(current!==generation)return;metadata=data;video.dataset.steps=(data.stills||[]).map(x=>x.start).join(',');video.dataset.filmDuration=String(data.playbackDuration??data.duration);routeScan=routeScanSchedule(data);framing=filmFraming(filmSource.base,kind,data);capFraming();loadStill();requestSeek();changed();}
  catch(error){if(current===generation&&error.name!=='AbortError'){failed=true;changed();}}
  finally{loading--;}
 }
 video.addEventListener('playing',()=>{shown=true;updateVisibility();changed();});
 video.addEventListener('loadedmetadata',requestSeek);
 video.addEventListener('loadeddata',requestSeek);
 video.addEventListener('progress',requestSeek);
 video.addEventListener('seeked',()=>{if(matches()){shown=true;updateVisibility();}requestSeek();changed();});
 video.addEventListener('error',()=>{
  if(isStillOnly(reduced.matches,navigator.connection))return;
  failed=true;shown=false;loadStill();updateVisibility();changed();
  // A transient range-request failure gets one retry, retaining the chapter
  // still and requested frame. Repeated failures remain a usable still view.
  if(enabled&&navigator.onLine!==false&&networkRetries<1&&[2,4].includes(video.error?.code)){
   networkRetries++;const current=generation;
   retryTimer=setTimeout(()=>{if(current!==generation||!enabled||!failed)return;failed=false;video.load();requestSeek();changed();},600);
  }
 });
 reduced.addEventListener('change',()=>{kind='';source();});

 function draw(p){
  wanted=clamp(p);requestSeek();if(!metadata)return {p:wanted,loading:true};
  const originalP=sourceProgress();
  // Cargo's stage and overlays follow the displayed movie during native playback.
  // A pending scrub retains the last decoded camera; its sought frame changes both
  // film and host framing together on seeked. Other scene clocks stay unchanged.
  const decodedScene=(name==='cargo'||name==='field')&&shown&&!usingStill();
  if(decodedScene&&!video.seeking)lastPresentedTime=filmTime(video.currentTime);
  const sampleP=presentingStill()?(chapterStill()?.p??originalP):decodedScene?
   clamp(lastPresentedTime*metadata.fps/(metadata.frames-1)):originalP;
  const samples=metadata.samples,frameIndex=sampleP*(metadata.frames-1)/3,index=Math.min(samples.length-2,Math.floor(frameIndex));
  const a=samples[Math.max(0,index)],b=samples[Math.max(0,index)+1]||a;
  const state=interpolateRecordedState(a,b,clamp((sampleP-a.p)/Math.max(.000001,b.p-a.p)));
  const w=canvas.clientWidth||host.clientWidth,h=canvas.clientHeight||host.clientHeight;
  const {scale,dx,dy}=place(w,h,sampleP*(metadata.frames-1)/metadata.fps,state);
  const point=v=>({...v,x:v.x*scale+dx,y:v.y*scale+dy});
  if(state.labels)state.labels=state.labels.map(point);
  if(state.annotation)state.annotation=point(state.annotation);
  if(state.route?.properties)state.route.properties=state.route.properties.map(v=>{const q=point(v);if(v.box)q.box={x0:v.box.x0*scale+dx,y0:v.box.y0*scale+dy,x1:v.box.x1*scale+dx,y1:v.box.y1*scale+dy};const sc=routeScan[v.id];if(sc)q.scan={...sc,t:clamp((sampleP-sc.start)/(sc.end-sc.start))};return q;})   // 10-29: house boxes (auto-quote); 10-30: scan clock t per house, a pure function of the film frame
  const workflowP=state.workflowP??sampleP;
  // A film whose picture does not come from the 3D scene (vision.overlay:false) keeps the
  // measured-scope rows for the quote panel but draws no outlines over the footage.
  // Outlines detected on the film itself carry vision.track (yardTrack above): they are drawn
  // only on the frames of the tracked shots and move with the camera.
  if(metadata.vision){
   const full=metadata.vision,classification=clamp((workflowP-.205)/.065),measuring=clamp((workflowP-.275)/.05);
   const count=workflowP<.205?0:Math.min(full.total,Math.floor(classification*full.total)+1);
   if(visionOf!==full){const {track,source,...rest}=full;visionBase=rest;visionOf=full;}
   const follow=full.track?yardTrack(full.track,sampleP*(metadata.frames-1)):null;
   const yardShown=full.overlay!==false&&(!full.track||!!follow)&&workflowP>=.20&&workflowP<.46&&!state.route?.active;
   const onGround=follow?v=>point(follow.ground(v)):point,sized=b=>({...point(b),width:b.width*scale,height:b.height*scale});
   const observe=o=>{
    const polygons=o.polygons?.map(poly=>poly.map(onGround)),parts=follow&&o.boxes?o.boxes.map(id=>sized(follow.box(id))):o.parts?.map(sized);
    const tracked=follow&&o.follow?follow.box(o.follow):null;
    const box=tracked?sized(tracked):follow&&polygons?.length?boundsOf(polygons.flat()):follow&&parts?.length?boundsOf(parts.flatMap(b=>[b,{x:b.x+b.width,y:b.y+b.height}])):sized(o.box);
    return {...o,box,polygons,parts,anchor:o.anchor?onGround(o.anchor):undefined};
   };
   const cover=yardShown&&follow?follow.cover.map(flat=>{const poly=[];for(let n=0;n<flat.length;n+=2)poly.push(point({x:flat[n],y:flat[n+1]}));return poly;}):[];
   state.vision={...visionBase,visible:yardShown,mix:1,count,classification,measuring,measured:measuring>=1,stage:workflowP>=.34?'localize':measuring>0?'measure':'classify',activeId:full.observations[Math.min(count-1,full.total-1)]?.id,origin:point(follow?follow.origin():full.origin),cover,film:{x:dx,y:dy,width:metadata.width*scale,height:metadata.height*scale},observations:yardShown?full.observations.slice(0,count).map(observe):[]};
   state.yardReveal=1;
  }
  // Every other shot with houses in view (timeline scan, qa-tools yard_houses.py): a frame around each house the cameras
  // pass, followed sample to sample. Never together with the measured scope of the aerial shots.
  if(metadata.scan){
   const frame=sampleP*(metadata.frames-1),shot=metadata.scan.shots.find(s=>frame>=s.start-.5&&frame<=s.end+.5);let houses=[];
   if(shot&&!state.vision?.visible){
    const f=Math.max(shot.start,Math.min(shot.end,frame));let i=0;while(i<shot.frames.length-2&&shot.frames[i+1]<=f)i++;
    const j=Math.min(i+1,shot.frames.length-1),span=shot.frames[j]-shot.frames[i],k=span?(f-shot.frames[i])/span:0;
    houses=shot.houses.map((series,n)=>{const a=series[i],b=series[j]||a;if(!a)return null;const [x,y,width,height]=a.map((v,c)=>v+(b[c]-v)*k),q=point({x,y});
     return {n,age:(f-shot.frames[series.findIndex(Boolean)])/metadata.fps,box:{x:q.x,y:q.y,width:width*scale,height:height*scale}};}).filter(Boolean);
   }
   state.scan={visible:houses.length>0,houses,film:{x:dx,y:dy,width:metadata.width*scale,height:metadata.height*scale}};
  }
  return {...state,p:wanted,workflowP,sourceProgress:sampleP,playback:presentingStill()?'still':'recorded',videoTime:video.currentTime,presentationTime:sampleP*(metadata.frames-1)/metadata.fps,videoTarget:targetTime(),videoReady:shown,loading:!hasPresentation(),frameReused:true,webglFrames:0};
 }
 await source();
 return {draw,async retry(){if(failed||video.error){kind='';await source();}return !failed;},resize(){placed='';phonePush=undefined;source();requestSeek();},setFrameWindow(rect){frameWindow=rect||null;},get framing(){return lastPlace;},setPalette(){},setActive(value){enabled=value;if(value)requestSeek();else video.pause();},setVisible(value){visible=value;updateVisibility();},get ready(){return hasPresentation();},get atTarget(){return hasPresentation()&&(presentingStill()?stillFile===chapterStill()?.file:!video.seeking&&matches());},get failed(){return failed;},get duration(){return playbackDuration();},get rewind(){const r=rewind();return r?{start:r.start}:null;},inspect:()=>({playback:presentingStill()?'still':'recorded',kind,zoom:lastPlace?.zoom,ready:hasPresentation(),failed,loading:!!loading,videoTime:video.currentTime,videoTarget:targetTime()}),video};
}

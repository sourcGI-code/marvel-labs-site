// One atomic manifest selects complete scene timelines. During a desktop-first
// rollout, each viewport keeps its own complete timeline until the pair is ready.
// A later cargo correction cannot replace a newer neighborhood/operator film.
const fallback={"version":1,"cargo":{"base":"assets/scene-recovery-v2/cargo","revision":"scene-recovery-3d-20261125","desktop":{"base":"assets/scene-recovery-v2/cargo","revision":"launch-delivery60b-20261125","kind":"desktop","trueWorld":{"version":1,"nativeWidth":2560,"nativeHeight":1600,"renderWidth":4608,"renderHeight":2048,"cropX":1328,"cropY":224},"videoFile":"desktop-web.mp4","quality":"launch-stage-delivery","nativeVideo":{"file":"desktop-web.mp4","width":2304,"height":1024,"framerate":60,"bitrate":3834616,"codec":"avc1.640032"},"motionFps":60,"modelRevision":"realism-v2","reversedCopy":true},"videoFile":"mobile-web.mp4","quality":"native-30fps-every-frame-rendered","motionFps":30,"nativeVideo":{"file":"mobile-web.mp4","width":1080,"height":2160,"framerate":30,"bitrate":2515497,"codec":"avc1.640032"},"modelRevision":"realism-v2","reversedCopy":true},"field":{"base":"assets/scene-recovery-v2/field","revision":"field-jobfirst-20261204-clear-170442","neighborhood":true,"operator":true,"timelineFrames":1690,"operatorStartFrame":636,"howItWorks":{"fieldLeadFrames":0,"deliveryStartFrame":836,"deliveryFrames":854,"order":"job-first","trim":"tune-161933","timeMap":[[0,0],[351,117],[354,118],[599,310],[600,311],[937,360],[944,361],[1172,450],[1322,451],[1404,533],[1570,534],[1671,635],[1672,636],[1970,835],[1972,836],[2073,937],[2182,938],[2295,1051],[2296,1052],[2475,1231],[2476,1232],[2805,1561],[2806,1562],[2931,1689],[2961,1689]]},"kind":"desktop","videoFile":"desktop.mp4","motionFps":30,"liteVideoFile":"desktop-lite.mp4","quality":"realistic-walkthrough-30fps","nativeVideo":{"file":"desktop.mp4","width":1920,"height":1080,"framerate":30,"bitrate":3593116,"codec":"avc1.640032"},"footage":"ai-generated","reversedCopy":true,"video4kFile":"desktop-4k.mp4","video4kCodec":"av01.0.12M.08"},"opening":{"base":"assets/scene-recovery-v2/opening","revision":"void-20261203a-phone","desktop":{"base":"assets/scene-recovery-v2/opening","revision":"void-20261203a","kind":"desktop","trueWorld":{"version":1,"nativeWidth":2560,"nativeHeight":1600,"renderWidth":4608,"renderHeight":2048,"cropX":1328,"cropY":224},"videoFile":"desktop-hq-void.mp4","lightVideoFile":"desktop-hq-void-2880.mp4","quality":"launch-intro","nativeVideo":{"file":"desktop-hq-void.mp4","width":3840,"height":1706,"framerate":60,"bitrate":11439870,"codec":"avc1.640034"},"motionFps":60,"modelRevision":"realism-v2","playbackRevision":"opening-continuity-20261122","duration":7.833333,"rewind":{"start":7.833333},"ladder":9,"glide":false},"modelRevision":"realism-v2","videoFile":"mobile-hq-void.mp4","motionFps":60,"nativeVideo":{"file":"mobile-hq-void.mp4","width":1440,"height":1080,"framerate":60,"bitrate":4308741,"codec":"avc1.64002a"},"quality":"launch-intro","playbackRevision":"opening-continuity-20261122","duration":7.833333333333333,"rewind":{"start":7.833333333333333},"ladder":9},"fieldMobile":{"base":"assets/scene-recovery-v2/field","revision":"field-jobfirst-20261204-clear-170442","neighborhood":true,"operator":true,"timelineFrames":1690,"operatorStartFrame":636,"howItWorks":{"fieldLeadFrames":0,"deliveryStartFrame":836,"deliveryFrames":854,"order":"job-first","trim":"tune-161933","timeMap":[[0,0],[351,117],[354,118],[599,310],[600,311],[937,360],[944,361],[1172,450],[1322,451],[1404,533],[1570,534],[1671,635],[1672,636],[1970,835],[1972,836],[2073,937],[2182,938],[2295,1051],[2296,1052],[2475,1231],[2476,1232],[2805,1561],[2806,1562],[2931,1689],[2961,1689]]},"kind":"mobile","videoFile":"mobile.mp4","motionFps":30,"nativeVideo":{"file":"mobile.mp4","width":1280,"height":720,"framerate":30,"bitrate":2176477,"codec":"avc1.64001F"},"liteVideoFile":"mobile-lite.mp4","quality":"realistic-walkthrough-30fps","footage":"ai-generated","reversedCopy":true},"modelRevision":"realism-v2","sceneRevision":"scene-recovery-20261109b"};
let sources=fallback,pending;
const validEntry=value=>value&&typeof value.base==='string'&&/^assets\/[a-zA-Z0-9_/-]+$/.test(value.base)&&!value.base.split('/').includes('..')&&typeof value.revision==='string'&&(value.mediaBase===undefined||(typeof value.mediaBase==='string'&&/^(?:https:\/\/[a-zA-Z0-9._-]+\/|assets\/)[a-zA-Z0-9._/-]+$/.test(value.mediaBase)&&!value.mediaBase.split('/').includes('..')));   // 10-29: mediaBase = where the big .mp4 lives (GitHub Pages caps files at 100 MB); the timeline json and stills stay under base
const validField=value=>validEntry(value)&&typeof value.neighborhood==='boolean'&&typeof value.operator==='boolean'&&Number.isInteger(value.timelineFrames)&&value.timelineFrames>=2&&(!value.operator||(Number.isInteger(value.operatorStartFrame)&&value.operatorStartFrame>=0&&value.operatorStartFrame<value.timelineFrames));
// Preserve the separate static-phone archive when main workday films advance.
const archiveFieldSources=manifest=>{
 const archive=typeof document!=='undefined'&&document.body?.dataset.filmVariant==='static'?manifest.fieldVariants?.static:null;
 return archive?{...manifest,field:archive.field,fieldMobile:archive.fieldMobile}:manifest;
};
const forViewport=(manifest,kind)=>{manifest=archiveFieldSources(manifest);return {...manifest,opening:manifest.opening??fallback.opening,field:manifest.fieldMobile&&kind==='mobile'?manifest.fieldMobile:manifest.field};};
const initialFieldKind=()=>typeof innerWidth!=='undefined'&&(innerWidth<=760||(innerWidth<=1024&&typeof innerHeight!=='undefined'&&innerHeight>innerWidth))?'mobile':'desktop';
export function loadFilmSources(){
 return pending??=(async()=>{
  const fieldKind=initialFieldKind();
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),2500);
  try{
   const response=await fetch(new URL('film-sources-hqworld4.json?v=field-restored-20261122',import.meta.url),{cache:'no-store',signal:controller.signal});
   if(!response.ok)throw Error('Film manifest unavailable');
   const next=await response.json();
   if(next.version!==1||!validEntry(next.cargo)||!validField(next.field))throw Error('Invalid film manifest');
   if(next.opening!==undefined&&!validEntry(next.opening))throw Error('Invalid opening film');
   const split=next.fieldMobile!==undefined;
   if(split?(!validField(next.fieldMobile)||next.field.kind!=='desktop'||next.fieldMobile.kind!=='mobile'):next.field.kind!==undefined)throw Error('Invalid viewport film pair');
   const archive=next.fieldVariants?.static;
   if(archive&&(!validField(archive.field)||!validField(archive.fieldMobile)))throw Error('Invalid static-phone archive pair');
   sources=forViewport(next,fieldKind);
  }catch{sources=forViewport(fallback,fieldKind);}
  finally{clearTimeout(timeout);}
  await chooseDesktopFilms();
  if(typeof document!=='undefined'&&document.body){
   const data=document.body.dataset;
   data.neighborhood=String(sources.field.neighborhood);
   data.operatorSequence=String(sources.field.operator);
   data.fieldTimelineFrames=String(sources.field.timelineFrames);
   if(sources.field.operator)data.operatorStartFrame=String(sources.field.operatorStartFrame);else delete data.operatorStartFrame;
   if(sources.field.mediaBase)data.fieldMediaBase=sources.field.mediaBase;else delete data.fieldMediaBase;   // 10-29: the movie's host, read by recorded-scene.js
  }
  return sources;
 })();
}
// Portrait devices keep the original mobile movie. Portrait desktop windows use
// that same existing asset; landscape proofs do not authorize a portrait render.
export const introFilmKind=()=>innerHeight>=innerWidth?'mobile':'desktop';
// 11-25 local test: ?intro=NAME plays opening/desktop-hq-NAME.mp4 (the background versions), same length as the manifest film
const introVariant=(()=>{try{const v=new URLSearchParams(location.search).get('intro');return /^[a-z]{2,12}$/.test(v||'')?v:null;}catch{return null;}})();
export function sceneFilmSource(name,kind){const entry=sources[name]??fallback[name];const picked=kind==='desktop'&&entry.desktop?entry.desktop:entry;
 if(name==='opening'&&introVariant&&picked===entry.desktop)return {...picked,videoFile:`desktop-hq-${introVariant}.mp4`,revision:`${picked.revision}-${introVariant}`,nativeVideo:{...picked.nativeVideo,file:`desktop-hq-${introVariant}.mp4`}};
 return picked;}
async function chooseDesktopFilms(){if(introFilmKind()==='mobile')return;for(const name of ['opening','cargo']){const entry=sources[name]?.desktop;if(entry){entry.videoFile??='desktop.mp4';entry.quality=entry.quality||'draft';if(document.body)document.body.dataset[name+'FilmQuality']=entry.quality;}}}

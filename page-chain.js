// 12-08 owner: "when I scroll down it should go to the next page exactly like desktop". Each menu item is its own
// page now; this joins them again for scrolling. Scrolling down past the end of a page opens the next one, scrolling
// up at the very top opens the one before, in the order the one-page site ran: Home, 01 The numbers, 02 See it work,
// 03 Specs & pricing, 04 App. The last page ends on the footer. Plain (non-staged) pages scroll normally: not used there.
(function(){
 const ORDER=['index.html','numbers.html','see-it-work.html','specs-pricing.html','app.html'];
 const root=document.documentElement,at=ORDER.indexOf(location.pathname.split('/').pop()||'index.html');
 if(at<0||root.dataset.flow||root.dataset.snapshot)return;
 const next=ORDER[at+1]||null,prev=at>0?ORDER[at-1]:null,loaded=performance.now(),KEY='marvel-chain-arrived';
 let arrived=false;try{arrived=sessionStorage.getItem(KEY)==='1';sessionStorage.removeItem(KEY);}catch{}
 let lastDown=0,leaving=false,footerSince=0,touchY=null,topAtStart=false;
 const style=document.createElement('style');style.textContent='html.page-leaving body{opacity:0;transition:opacity .14s ease}';document.head.append(style);
 const scene=()=>document.body.dataset.activeScene||'';
 const staged=()=>!root.dataset.flow&&!root.dataset.snapshot;
 function go(file){
  if(leaving||!file||!staged())return;leaving=true;
  try{sessionStorage.setItem(KEY,'1');}catch{}
  root.classList.add('page-leaving');setTimeout(()=>{location.href=file==='index.html'?'./':file;},140);
 }
 // Back to a page kept in memory by the browser: show it again, on the footer it was left on.
 addEventListener('pageshow',()=>{leaving=false;root.classList.remove('page-leaving');});
 function down(){lastDown=performance.now();if(next&&scene()==='footer'&&footerSince&&lastDown-footerSince>900)go(next);}
 function up(atTop){if(prev&&atTop&&performance.now()-loaded>1500&&scene()!=='footer')go(prev);}
 // The scroll that opened this page is still running when it arrives (a trackpad keeps sending for a moment):
 // it must not carry on through this page too.
 addEventListener('wheel',event=>{
  if(arrived&&performance.now()-loaded<900){event.stopImmediatePropagation();event.preventDefault();return;}
  if(Math.abs(event.deltaY)<8)return;
  if(event.deltaY>0)down();else up(scrollY<=2);
 },{capture:true,passive:false});
 addEventListener('touchstart',event=>{touchY=event.touches[0].clientY;topAtStart=scrollY<=2;},{passive:true});
 addEventListener('touchmove',event=>{
  if(touchY===null)return;const dy=event.touches[0].clientY-touchY;
  if(dy<-40)down();else if(dy>90)up(topAtStart&&scrollY<=2);
 },{passive:true});
 addEventListener('touchend',()=>{touchY=null;},{passive:true});
 addEventListener('keydown',event=>{
  if(event.target.closest?.('input,textarea,select,[contenteditable]'))return;
  if(['PageDown','ArrowDown','End',' '].includes(event.key))down();else if(['PageUp','ArrowUp'].includes(event.key))up(scrollY<=2);
 });
 // The footer coming up right after a scroll down means the visitor scrolled past the end of this page.
 new MutationObserver(()=>{
  if(scene()!=='footer'){footerSince=0;return;}
  const now=performance.now();footerSince||=now;
  if(next&&now-lastDown<2500&&now-loaded>1200)go(next);
 }).observe(document.body,{attributes:true,attributeFilter:['data-active-scene']});
})();

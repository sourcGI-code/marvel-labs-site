import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, access} from 'node:fs/promises';
import vm from 'node:vm';
import {JSDOM} from 'jsdom';
import {selectVideoFile, isStillOnly} from '../../video-delivery.js';

const root = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const documentFor = async path => new JSDOM(await read(path), {url:`https://marvellabs.shop/${path}`}).window.document;

test('a question typed before the FAQ module loads can be submitted after initialization', async () => {
  const dom = new JSDOM(await read('crew-chat.html'), {url:'https://marvellabs.shop/crew-chat.html', runScripts:'outside-only', pretendToBeVisual:true});
  const closeWindow=dom.window.close.bind(dom.window);
  const input = dom.window.document.querySelector('#chat-question');
  const send = dom.window.document.querySelector('#chat-send');
  input.value = 'How wide and tall are both trailers?';
  input.dispatchEvent(new dom.window.Event('input', {bubbles:true}));
  assert.equal(send.disabled, true, 'the HTML is initially waiting for the module');
  // Exercise initialization without calling the public model service.
  dom.window.CHAT_ENDPOINT = 'https://example.test/chat';
  const requests=[];
  dom.window.fetch = async (url,options) => {
    requests.push(JSON.parse(options.body));
    return {ok:true,json:async()=>({answer:'Both trailers are 8.5 ft wide and 7.5 ft tall.'})};
  };
  vm.runInContext((await read('crew-chat.js')).replace(/^import .*;\n/, ''), dom.getInternalVMContext());
  assert.equal(send.disabled, false);
  send.click();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests[0].messages[0].content,'How wide and tall are both trailers?');
  const reply = dom.window.document.querySelector('.message-assistant').textContent;
  assert.match(reply, /8\.5/);
  assert.match(reply, /7\.5/);
  assert.equal(input.value, '');
  assert.equal(send.disabled, true);
  closeWindow();
});

test('hover cannot silently change the selected deposit; explicit choices still work',async()=>{
  const dom=new JSDOM(await read('reserve.html'),{url:'https://marvellabs.shop/reserve.html?size=16&plan=lease'});
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,CustomEvent:dom.window.CustomEvent});
  vm.runInNewContext(await read('reserve-config.js'),{window});
  await import(new URL('reserve-page.js?test=explicit-selection',root));
  const form=document.querySelector('form'),sec=document.querySelector('.rv'),other=form.querySelector('[name="size"][value="20"]');
  const event=new window.Event('pointerenter',{bubbles:true});Object.defineProperty(event,'pointerType',{value:'mouse'});other.closest('label').dispatchEvent(event);
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(form.querySelector('[name="size"]:checked').value,'16');
  assert.match(form.querySelector('.rv-summary').textContent,/16 ft/);
  other.click();assert.equal(form.querySelector('[name="size"]:checked').value,'20');
  sec.dispatchEvent(new window.CustomEvent('rs:size',{detail:'16'}));assert.equal(form.querySelector('[name="size"]:checked').value,'16','explicit stage selection is supported');
  form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  sec.dispatchEvent(new window.CustomEvent('rs:size',{detail:'20'}));assert.equal(form.querySelector('[name="size"]:checked').value,'16','review selection is locked');
  assert.match(form.querySelector('[data-order]').textContent,/16 ft/);dom.window.close();
});

test('deposit and applicable tax are clear in initial HTML, review and consent',async()=>{
  for(const page of ['reserve.html','reserve-studio.html','reserve-light-outdoor.html','reserve-light-white.html','reserve-light-reveal.html']){
    const doc=await documentFor(page);assert.match(doc.querySelector('[data-panel="configure"] .rv-due').textContent,/applicable tax/i);
    assert.match(doc.querySelector('[data-panel="review"] .rv-due').textContent,/applicable tax/i);
  }
  const dom=new JSDOM(await read('reserve.html'),{url:'https://marvellabs.shop/reserve.html'});
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,CustomEvent:dom.window.CustomEvent});
  vm.runInNewContext(await read('reserve-config.js'),{window});await import(new URL('reserve-page.js?test=tax-copy',root));
  const form=document.querySelector('form');form.dispatchEvent(new window.Event('submit',{bubbles:true,cancelable:true}));
  assert.match(form.querySelector('.rd-consent').textContent,/\$100 USD plus applicable tax/);
  assert.match(form.querySelector('[data-order]').textContent,/TaxApplicable tax/);
  assert.match(form.querySelector('.rd-payment').textContent,/installment.*not the trailer lease/);
  assert.equal(form.querySelector('[type="submit"]').textContent,'Continue to payment ↗');dom.window.close();
});

test('initial reservation HTML agrees with live checkout without requiring JavaScript to read policies', async () => {
  const context = {window:{}};
  vm.runInNewContext(await read('reserve-config.js'),context);
  assert.equal(context.window.MARVEL_RESERVE.mode,'shopify-live');
  for (const name of ['reserve.html','reserve-studio.html','reserve-light-outdoor.html','reserve-light-white.html','reserve-light-reveal.html']) {
    const doc = await documentFor(name);
    assert.match(doc.body.textContent,/RESERVATIONS OPEN/);
    assert.doesNotMatch(doc.body.textContent,/CHECKOUT NOT OPEN|checkout is not open|checkout is simulated|\$100 now/i);
    const policies=doc.querySelector('.rd-policies');
    assert.equal(policies.hidden,false);
    // The published reserve page opens the site's own reservation agreement; the unpublished variant pages still name the store's copy.
    const agreement=name==='reserve.html'?['https://marvellabs.shop/reservation-agreement.html']:['https://marvellabs.shop/reservation-agreement.html','https://cr1bpi-qf.myshopify.com/policies/terms-of-service'];
    assert.ok([...policies.querySelectorAll('a')].some(a=>agreement.includes(a.href)),`${name}: no link to the reservation agreement`);
    if(name==='reserve.html')assert.doesNotMatch(await read(name),/myshopify\.com\/policies/,'the reserve page must not send a visitor to the store for a policy');
    assert.equal(doc.querySelector('[type="submit"]').disabled,true,'payment cannot run before validation initializes');
  }
});

test('old model pages send visitors to the reservation page with that size and keep campaign tags',async()=>{
  // Owner 2026-11-20: "I just entirely want the reserve.html to be there".
  for(const size of ['16','20']) {
    const html=await read(`trailer-${size}.html`),doc=await documentFor(`trailer-${size}.html`);
    assert.equal(doc.querySelector('meta[http-equiv="refresh"]').content,`0;url=reserve.html?size=${size}`);
    assert.match(html,new RegExp(`location\\.replace\\('reserve\\.html\\?size=${size}'\\+\\(location\\.search`),'campaign tags must survive the redirect');
    assert.match(doc.querySelector('meta[name="robots"]').content,/noindex/);
    assert.equal(doc.querySelector('link[rel="canonical"]').href,'https://marvellabs.shop/reserve.html');
    assert.ok(doc.querySelector(`a[href="reserve.html?size=${size}"]`));
  }
  for(const file of ['index.html','media.html','specifications.html','about.html','contact.html','technology.html','validation.html','partners.html','reservation-help.html','reserve.html']) {
    assert.doesNotMatch(await read(file),/href="trailer-(?:16|20)\.html/,`${file} still links to a removed model page`);
  }
  for(const file of ['sitemap.xml','llms.txt'])assert.doesNotMatch(await read(file),/trailer-(?:16|20)\.html/,file);
  const specs=await documentFor('specs-pricing.html');   // 2026-12-04: the sizes section is its own page
  for(const size of ['16','20'])assert.ok(specs.querySelector(`#sizes a.offer-button[href="reserve.html?size=${size}"]`),`specs page ${size} ft button opens the reservation`);
});

test('the legal documents are pages of this site with the store policy wording',async()=>{
  // 2026-12-02: reservation agreement, refund policy and privacy policy are the site's own pages (tools: the
  // generator keeps the store's wording word for word; only the contact address differs). terms.html forwards.
  for(const [page,policy,heading] of [['privacy.html','privacy-policy','Privacy policy'],['reservation-agreement.html','terms-of-service','Reservation agreement'],['reservation-refunds.html','refund-policy','Refund policy']]) {
    const html=await read(page),doc=await documentFor(page);
    assert.equal(doc.querySelector('link[rel="canonical"]').href,`https://marvellabs.shop/${page}`,`${page} is its own canonical address`);
    assert.equal(doc.querySelector('meta[http-equiv="refresh"]'),null,`${page} must not forward anywhere`);
    assert.equal(doc.querySelector('meta[name="robots"]'),null,`${page} is indexable`);
    assert.equal(doc.querySelectorAll('h1').length,1);
    assert.equal(doc.querySelector('h1').textContent,heading);
    assert.ok(doc.querySelector('.legal-body').textContent.trim().length>300,`${page} carries the policy text itself`);
    assert.ok([...doc.querySelectorAll('a')].some(a=>a.href===`https://cr1bpi-qf.myshopify.com/policies/${policy}`),`${page} names the store's copy of the same policy`);
    assert.match(html,/hello@marvellabs\.com/);
    assert.doesNotMatch(html,/jaxon@/,`${page} uses the site's shared address`);
    assert.equal(doc.querySelectorAll('script[src]').length,0,`${page} loads no marketing or analytics script`);
    assert.doesNotMatch(doc.body.textContent,/No payment processor|checkout is simulated|No funds are collected/i);
  }
  const terms=await documentFor('terms.html');
  assert.equal(terms.querySelector('meta[http-equiv="refresh"]').content,'0;url=reservation-agreement.html');
  assert.equal(terms.querySelector('link[rel="canonical"]').href,'https://marvellabs.shop/reservation-agreement.html');
  assert.match(terms.querySelector('meta[name="robots"]').content,/noindex/);
  const sitemap=await read('sitemap.xml');
  for(const page of ['reservation-agreement.html','reservation-refunds.html','privacy.html'])assert.match(sitemap,new RegExp(`<loc>https://marvellabs\\.shop/${page.replace('.','\\.')}</loc>`),`${page} is in the sitemap`);
  assert.doesNotMatch(sitemap,/terms\.html/);
});

test('all size and plan deep links select the intended live form and review',async()=>{
  for(const size of ['16','20'])for(const plan of ['buy','lease']) {
    const dom=new JSDOM(await read('reserve.html'),{url:`https://marvellabs.shop/reserve.html?size=${size}&plan=${plan}`});
    Object.assign(globalThis,{window:dom.window,document:dom.window.document,location:dom.window.location,CustomEvent:dom.window.CustomEvent});
    vm.runInNewContext(await read('reserve-config.js'),{window});
    await import(new URL(`reserve-page.js?test=${size}-${plan}`,root));
    const form=document.querySelector('form');
    assert.equal(form.querySelector('[name="size"]:checked').value,size);
    assert.equal(form.querySelector('[name="plan"]:checked').value,plan==='lease'?'free':'buy');
    form.dispatchEvent(new window.Event('submit',{cancelable:true,bubbles:true}));
    assert.match(form.querySelector('[data-order]').textContent,new RegExp(`${size} ft`));
    assert.match(form.querySelector('[data-order]').textContent,plan==='lease'?/lease/i:/Buy/);
    if(plan==='lease')assert.match(form.querySelector('[data-order]').textContent,/\$0 lease/);
    assert.equal(form.querySelector('[name="consent"]').checked,false);
    dom.window.close();
  }
});

test('a 4K-capable desktop gets the 3840x2160 AV1 film; small screens, phones, other browsers and slow links do not',()=>{
  const desktop={base:'assets/x',kind:'desktop',videoFile:'desktop.mp4',liteVideoFile:'desktop-lite.mp4',video4kFile:'desktop-4k.mp4',video4kCodec:'av01.0.12M.08'};
  const mobile={base:'assets/x',kind:'mobile',videoFile:'mobile.mp4',liteVideoFile:'mobile-lite.mp4'};
  const env=(width,dpr,answer)=>({screen:{width},devicePixelRatio:dpr,document:{createElement:()=>({canPlayType:()=>answer})}});
  const fast={effectiveType:'4g',downlink:10},page='https://marvellabs.shop/';
  assert.equal(selectVideoFile(desktop,'desktop',fast,page,env(1440,2,'probably')),'desktop-4k.mp4');
  assert.equal(selectVideoFile(desktop,'desktop',fast,page,env(1920,1,'probably')),'desktop.mp4');
  assert.equal(selectVideoFile(desktop,'desktop',fast,page,env(2560,1,'')),'desktop.mp4');
  assert.equal(selectVideoFile(desktop,'desktop',fast,page,env(2560,1,'maybe')),'desktop.mp4');
  assert.equal(selectVideoFile(desktop,'desktop',{effectiveType:'3g'},page,env(2560,2,'probably')),'desktop-lite.mp4');
  assert.equal(selectVideoFile(mobile,'mobile',fast,page,env(430,3,'probably')),'mobile.mp4');
  assert.equal(selectVideoFile({...desktop,video4kFile:undefined},'desktop',fast,page,env(2560,2,'probably')),'desktop.mp4');
});

test('media selects a lighter complete video on slow connections and stills for Data Saver',async()=>{
  const manifest=JSON.parse(await read('film-sources-hqworld4.json'));
  for(const key of ['field','fieldMobile']) {
    const source=manifest[key];
    assert.equal(selectVideoFile(source,source.kind,{effectiveType:'4g',downlink:10}),`${source.kind}.mp4`);
    assert.equal(selectVideoFile(source,source.kind,{effectiveType:'3g'}),`${source.kind}-lite.mp4`);
    const localPreview='http://127.0.0.1:8768/', connection={effectiveType:'4g',downlink:1.55};
    assert.equal(selectVideoFile(source,source.kind,connection,localPreview),`${source.kind}.mp4`);
    assert.equal(selectVideoFile(source,source.kind,{effectiveType:'3g'},localPreview),`${source.kind}-lite.mp4`);
    assert.equal(selectVideoFile({...source,mediaBase:'https://cdn.example.com/film'},source.kind,connection,localPreview),`${source.kind}-lite.mp4`);
    for(const file of [source.videoFile,source.liteVideoFile,source.video4kFile].filter(Boolean))await access(new URL(`${source.mediaBase || source.base}/${file}`,root));
  }
  assert.equal(isStillOnly(false,{saveData:true}),true);
  assert.equal(isStillOnly(true,{}),true);
  assert.equal(isStillOnly(false,{}),false);
  for(const file of ['recorded-scene-hqworld4.js','opening-film-hqworld4.js']) {
    const source=await read(file);
    assert.doesNotMatch(source,/response\.blob\(|localCopy\(|preload='auto'/,'playback failures must not fetch whole movies');
  }
});

test('website assistant acknowledges real payments and distinguishes final lease terms',async()=>{
  const {answerQuestion}=await import('../../crew-chat-answers.mjs');
  for(const question of ['How does the reservation work?','How much does the trailer cost?']) {
    const answer=answerQuestion(question,{}).answer.join(' ');
    assert.match(answer,/Shopify/);
    assert.doesNotMatch(answer,/no payment is taken|does not collect payment|checkout is a preview/);
  }
});

test('cargo loading waits for its chapter while explicit playback and fallback remain available',async()=>{
  const source=(await read('platform-hqworld4.js')).replace(/^import .*;\n/gm,'').replace('export async function createPlatform','async function createPlatform');
  async function fixture({reduced=false,failed=false}={}) {
    const dom=new JSDOM(await read('index.html'),{url:'https://marvellabs.shop/'});
    const {document}=dom.window;
    let progress=.18,loads=0,callbacks=[],timers=[],changed;
    const video=document.createElement('video');
    const film={video,failed,ready:!failed,playing:true,bufferedAhead:3,time:7.2,presentedTime:7.2,seek(){},opacity(){},pause(){},setActive(){},resize(){},retry(){},async play(){return true;}};
    const context={window:dom.window,document,location:dom.window.location,history:dom.window.history,URL,URLSearchParams,console,
      matchMedia:()=>({matches:reduced}),addEventListener:dom.window.addEventListener.bind(dom.window),
      requestAnimationFrame:fn=>{callbacks.push(fn);return callbacks.length;},setTimeout:fn=>{timers.push(fn);return timers.length;},clearTimeout(){},
      createFleetLabelMotion:()=>({update(){}}),createArrivalReveal:()=>({update(){},clear(){}}),
      createScrollMotion:()=>({snap:v=>v,step:v=>v,moving:false}),loadFilmSources:async()=>{},
      createOpeningFilm:(_,options)=>{changed=options.onChange;return film;},filmPose:v=>v,filmDuration:10,DELIVERY_END:.885,cargoProgress:v=>Math.max(0,(v-.25)/.635),revealDetails(){},
      createRecordedScene:async()=>{loads++;return {ready:true,atTarget:true,failed:false,video:document.createElement('video'),duration:18,draw:()=>({labels:[],split:0}),setVisible(){},setActive(){},async retry(){}};}
    };
    vm.createContext(context);vm.runInContext(source+'\nthis.makePlatform=createPlatform;',context);
    const api=await context.makePlatform(document.querySelector('#hero-canvas'),{readProgress:()=>progress,writeProgress:v=>{progress=v;},isActive:()=>true,paused:true});
    async function flush(){for(let i=0;i<4;i++){await Promise.resolve();const current=callbacks;callbacks=[];current.forEach(fn=>fn(i*16));const pending=timers;timers=[];pending.forEach(fn=>fn());}}
    return {api,flush,changed,loads:()=>loads,progress:v=>{progress=v;api.setProgress();},close:()=>dom.window.close()};
  }
  const page=await fixture();
  page.changed();await page.flush();assert.equal(page.loads(),0,'buffered opening must not preload cargo');
  page.progress(.25);await page.flush();assert.equal(page.loads(),0,'autoplay ending must not preload cargo');
  page.progress(.27);await page.flush();assert.equal(page.loads(),1,'entering the cargo chapter loads it');
  page.progress(.6);await page.flush();assert.equal(page.loads(),1,'the chapter reuses the existing player');page.close();
  const playback=await fixture();await playback.api.preparePlayback({progress:.25});await playback.flush();assert.equal(playback.loads(),1);playback.close();
  const reduced=await fixture({reduced:true});await reduced.flush();assert.equal(reduced.loads(),1);reduced.close();
  const failed=await fixture({failed:true});await failed.flush();assert.equal(failed.loads(),0,'a failed opening must not trigger a second large video download');failed.close();
});

test('zero-dollar lease stays separate from the reservation and operating costs',async()=>{
  for(const file of ['specs-pricing.html','reserve.html','reservation-help.html']) {
    const doc=await documentFor(file),text=doc.body.textContent;
    assert.match(text,/(?:Lease\s*(?:is\s*)?\$0|\$0\s+lease)/i,file);
    assert.match(text,/\$100/,file);
    assert.match(text,/operating costs/i,file);
    assert.doesNotMatch(text,/monthly\s+lease|\$0\s*\/\s*month|\$0\s+monthly/i,file);
  }
  const {answerQuestion}=await import('../../crew-chat-answers.mjs');
  for(const question of ['Compare Buy and Lease','What is the monthly lease cost?']) {
    assert.match(answerQuestion(question,{}).answer.join(' '),/\$0 lease/);
  }
});

test('historical previews disclose their status and cannot compete as current search pages',async()=>{
  for(const folder of ['yesterday','yesterday-rounded','yesterday-rounded-new-trailer']) {
    for(const file of ['index.html','trailer-16.html','trailer-20.html','marvel/index.html','marvel/sources.html']) {
      const doc=await documentFor(`${folder}/${file}`);
      assert.match(doc.querySelector('meta[name="robots"]').content,/noindex/);
      assert.match(doc.querySelector('[aria-label="Archived design"]').textContent,/does not describe the current offer/);
    }
    const doc=await documentFor(`${folder}/privacy.html`);
    assert.equal(doc.querySelector('link[rel="canonical"]').href,'https://cr1bpi-qf.myshopify.com/policies/privacy-policy');
  }
  const company=await documentFor('marvel/index.html');
  assert.equal(company.querySelector('link[rel="canonical"]').href,'https://marvellabs.shop/about.html');
  assert.match(company.querySelector('meta[http-equiv="refresh"]').content,/url=https:\/\/marvellabs.shop\/about.html/);
  assert.doesNotMatch(await read('robots.txt'),/Disallow: \/yesterday\//,'archive HTML must be crawlable to expose noindex');
  assert.match(await read('robots.txt'),/Disallow: \/crew\//,'interactive app remains excluded');
});

test('reservation page shows the trailer photograph and keeps the form available without WebGL',async()=>{
  const dom=new JSDOM(await read('reserve.html'),{url:'https://marvellabs.shop/reserve.html'});
  Object.assign(globalThis,{window:dom.window,document:dom.window.document});
  const section=document.querySelector('.reserve-stage');
  try {
    // The page ships in photograph mode and must not depend on Three.js.
    assert.equal(section.dataset.viewer,'image');
    assert.equal(document.querySelector('script[type="importmap"]'),null);
    await import('../../reserve-viewer.js?test=photograph');
    assert.equal(section.classList.contains('rs-live'),false);
    assert.match(new URL(section.querySelector('.rv-preview img').src).pathname,/trailer-photo-v1\/trailer-1536\.webp$/);
    assert.ok(section.querySelector('form'));
    section.dispatchEvent(new window.CustomEvent('rs:size',{detail:'16'}));
    assert.match(new URL(section.querySelector('.rv-preview img').src).pathname,/trailer-photo-v1\/trailer-1536\.webp$/);
    assert.match(section.querySelector('figcaption').textContent,/16 ft selected/);
    assert.equal(section.dataset.viewer,'image');
  } finally {
    dom.window.close();
  }
});

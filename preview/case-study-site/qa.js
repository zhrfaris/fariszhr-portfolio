const presets={
 desktop:{name:'Desktop',w:1440,h:900},
 landscape:{name:'Tablet landscape',w:1024,h:768},
 tablet:{name:'Tablet portrait',w:820,h:1180},
 mobile:{name:'Mobile',w:390,h:844},
 small:{name:'Small mobile',w:360,h:800},
};
let current='compare',scaleMode='fit';
const stage=document.getElementById('stage');
const resize=new ResizeObserver(()=>fitFrames());
resize.observe(stage);
function fitFrames(){
 stage.querySelectorAll('.card').forEach(card=>{
  const w=Number(card.dataset.w),h=Number(card.dataset.h);
  const avail=card.querySelector('.viewport-scroll').clientWidth;
  const scale=(current==='compare'||scaleMode==='fit')?Math.min(1,Math.max(0.05,(avail-2)/w)):1;
  const vp=card.querySelector('.viewport');vp.style.width=(w*scale)+'px';vp.style.height=(h*scale)+'px';
  const iframe=vp.querySelector('iframe');iframe.style.width=w+'px';iframe.style.height=h+'px';iframe.style.transform='scale('+scale+')';
  card.querySelector('.viewport-label span').textContent=w+' × '+h+' · '+Math.round(scale*100)+'%';
 });
}
function render(){
 stage.classList.toggle('compare',current==='compare');
 stage.replaceChildren();
 const keys=current==='compare'?['desktop','tablet','mobile']:[current];
 for(const key of keys){
  const p=presets[key],card=document.createElement('section');card.className='card';card.dataset.w=p.w;card.dataset.h=p.h;
  const heading=document.createElement('div');heading.className='viewport-label';
  const name=document.createElement('strong');name.textContent=p.name;
  const dimensions=document.createElement('span');heading.append(name,dimensions);
  const scroll=document.createElement('div');scroll.className='viewport-scroll';
  const vp=document.createElement('div');vp.className='viewport';
  const frame=document.createElement('iframe');frame.title=p.name+' — MPMD';frame.width=p.w;frame.height=p.h;frame.style.width=p.w+'px';frame.style.height=p.h+'px';frame.src="./mpmd.html";
  vp.append(frame);scroll.append(vp);card.append(heading,scroll);stage.append(card);
 }
 document.querySelectorAll('[data-preset]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.preset===current)));
 document.querySelectorAll('[data-scale]').forEach(b=>{b.disabled=current==='compare'&&b.dataset.scale==='actual';b.setAttribute('aria-pressed',String(b.dataset.scale===(current==='compare'?'fit':scaleMode)))});
 fitFrames();
}
document.querySelectorAll('[data-preset]').forEach(b=>b.addEventListener('click',()=>{current=b.dataset.preset;render()}));
document.querySelectorAll('[data-scale]').forEach(b=>b.addEventListener('click',()=>{scaleMode=b.dataset.scale;document.querySelectorAll('[data-scale]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));fitFrames()}));
render();

async function runQA() {
 const btn=document.getElementById('run-qa'), report=document.getElementById('report');
 btn.disabled=true; report.textContent='Running real viewport checks…';
 const results=[];
 for(const width of [1440,1025,1024,820,768,651,650,390,375,360,320]){
  const frame=document.createElement('iframe');
  Object.assign(frame.style,{position:'absolute',left:'-20000px',top:'0',width:width+'px',height:'844px',transform:'none'});
  try{
   await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('load timeout')),15000);
    frame.onload=()=>{clearTimeout(timer);resolve()}; frame.src='./mpmd.html';document.body.append(frame);
   });
   const w=frame.contentWindow,d=frame.contentDocument;
   await d.fonts.ready;
   const imgs=[...d.images]; imgs.forEach(i=>i.loading='eager');
   await Promise.allSettled(imgs.map(i=>i.decode()));
   const el=s=>d.querySelector(s), css=s=>w.getComputedStyle(el(s)), shown=s=>css(s).display!=='none';
   const test=(label,pass)=>{if(!pass) fails.push(label)},fails=[];
   test('viewport',w.innerWidth===width);
   test('banner',shown('.case-banner')===(width>1024));
   test('back',shown('.site-head')===(width>1024));
   test('back label and weight',el('.header-back a span').textContent==='Back to home'&&css('.header-back a').fontWeight==='500');
   test('flat content surface',css('.case-surface').borderRadius==='0px');
   test('progression',shown('.toc')===(width>650));
   test('no horizontal overflow',d.documentElement.scrollWidth<=d.documentElement.clientWidth+1);
   test('all 13 images decoded',imgs.length===13&&imgs.every(i=>i.naturalWidth>0));
   test('full-resolution assets',imgs.filter(i=>i.width&&i.hasAttribute('width')).every(i=>i.naturalWidth===Number(i.getAttribute('width'))));
   test('static images',imgs.every(i=>!i.closest('a,button')));
   const links=[...d.querySelectorAll('.toc a')];test('progression anchors',links.length===7&&links.every(a=>d.getElementById(a.hash.slice(1))));
   if(width<=650){
    const [a,b,c]=[...d.querySelectorAll('.metadata > div')].map(x=>x.getBoundingClientRect());
    test('metadata 2+1',Math.abs(a.top-b.top)<1&&c.top>a.bottom);
    test('metadata gap',Math.abs(b.left-a.right-28)<1);
    test('metadata typography',css('.metadata dd').fontSize===css('body').fontSize&&css('.metadata dt').fontSize===css('body').fontSize);
    const gutter=el('.hero-summary').getBoundingClientRect().left;
    test('gutter',gutter>=(width<=375?24:28)-1);
   }
   if(width>1024){
    w.scrollTo(0,100);await new Promise(r=>setTimeout(r,100));
    test('sticky banner',css('.case-banner').position==='sticky'&&Math.abs(el('.case-banner').getBoundingClientRect().top)<1&&Number(css('.case-surface').zIndex)>Number(css('.case-banner').zIndex));
   }
   // Scroll-driven animation frames may be throttled in offscreen iframes. Test rail interaction in a visible viewport.
   results.push(width+'px  '+(fails.length?'FAIL: '+fails.join(', '):'PASS'));
  }catch(e){results.push(width+'px  ERROR: '+e.message)}finally{frame.remove()}
  report.textContent=results.join('\n');
 }
 btn.disabled=false;
}
document.getElementById('run-qa').addEventListener('click',runQA);

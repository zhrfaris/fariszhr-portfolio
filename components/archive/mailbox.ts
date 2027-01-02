import motion from "./mailbox-motion.json";
import { renderer } from "./mailbox-gl";
import r from "./recipient.module.css";

type Frame = { root: number[]; joints: number[]; sheets: Partial<Record<"photo" | "message" | "vertical", number[]>> };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (start: number, end: number, time: number) => {
  const x = Math.max(0,Math.min(1,(time-start)/(end-start)));
  return x*x*(3-2*x);
};

function sample(frames: Frame[], time: number): Frame {
  const index = Math.min(frames.length-1,time*motion.fps/1000);
  const a = frames[Math.floor(index)], b = frames[Math.ceil(index)];
  const blend = (u: number[], v: number[]) => u.map((n,i)=>mix(n,v[i],index%1));
  const sheets: Frame["sheets"] = {};
  for (const name of ["photo","message","vertical"] as const) {
    const from = a.sheets[name], to = b.sheets[name];
    if (from && to) sheets[name] = blend(from,to);
  }
  return { root: blend(a.root,b.root), joints: blend(a.joints,b.joints), sheets };
}

// Transform the actual DOM layers around the same paper origin. Measure once,
// before the first frame, so no layout reads compete with animation writes.
function paper(card: HTMLElement, stock: string, layers: string[]) {
  const elements = [stock,...layers].map(name => card.querySelector<HTMLElement>("."+name)!);
  const rect = elements[0].getBoundingClientRect();
  // A long letter unrolls below the fold. Never squeeze hundreds of lines
  // (or the photo above them) into the height of the opening.
  const baseHeight = stock === r.vertical ? 523 + (rect.width-345)*2/3 : 364;
  const extra = Math.max(0,rect.height-baseHeight);
  const height = rect.height-extra;
  const cx = rect.x+rect.width/2, cy = rect.y+height/2;
  for (const el of elements) {
    const box = el.getBoundingClientRect();
    el.style.transformOrigin = `${cx-box.x}px ${cy-box.y}px`;
  }
  return (pose: number[] | undefined, target: number[], settle: number) => {
    if (!pose) {
      for (const el of elements) el.style.opacity = "0";
      return;
    }
    // Preserve authored tilt and overshoot. Blend the reference landing
    // rectangle into the real one, including any extra message height.
    const x = pose[0]-mix(cx,target[0],settle);
    const y = pose[1]-mix(cy,target[1],settle);
    const w = mix(2/rect.width,1/target[3],settle);
    const h = mix(2/height,1/target[7],settle);
    const hidden = extra*(1-settle);
    for (const el of elements) {
      // Keep the top edge fixed as the stock extends under the text.
      const stockScale = el === elements[0] ? 1-hidden/rect.height : 1;
      const offset = height/2*(stockScale-1)*h;
      const a = pose[3]*w, b = pose[4]*w, c = pose[6]*h*stockScale, d = pose[7]*h*stockScale;
      el.style.opacity = "1";
      el.style.transform = `matrix(${a},${b},${c},${d},${x+pose[6]*offset},${y+pose[7]*offset})`;
      if (extra && el.classList.contains(r.fields)) el.style.clipPath = `inset(0 0 ${hidden}px)`;
    }
  };
}

export function play(card: HTMLElement, gl: WebGL2RenderingContext, bytes: ArrayBuffer,
  signal: AbortSignal, finish: () => void) {
  const mobile = matchMedia("(max-width: 650px)").matches;
  const track = mobile ? motion.mobile : motion.desktop;
  const last: Frame = track.frames[track.frames.length-1];
  const dark = !!card.closest('[data-archive-theme="dark"]');
  const width = innerWidth, height = innerHeight;
  const gain = Math.min(1/track.dpr,width/(mobile ? 786 : 720),height/(mobile ? 1500 : 880));
  const canvas = gl.canvas as HTMLCanvasElement;
  // Limit GPU work to the mailbox footprint, independent of monitor size.
  const density = Math.min(2,devicePixelRatio);
  const cw = Math.min(width,Math.ceil(870*gain*track.dpr));
  const ch = Math.min(height,Math.ceil(1024*gain*track.dpr));
  canvas.width = Math.round(cw*density);
  canvas.height = Math.round(ch*density);
  canvas.style.width = cw+"px";
  canvas.style.height = ch+"px";
  const draw = renderer(gl,bytes,dark);
  const shadow = document.createElement("div");
  shadow.className = r.ground;
  shadow.setAttribute("aria-hidden","true");
  const front = mobile ? paper(card,r.vertical,[r.photo,r.head,r.fields]) : paper(card,r.print,[r.photo]);
  const back = mobile ? null : paper(card,r.sheet,[r.head,r.fields]);
  const reader = card.parentElement!;
  reader.append(shadow,canvas);
  let frame = 0;
  signal.addEventListener("abort",()=>{
    cancelAnimationFrame(frame);
    shadow.remove();
    canvas.remove();
    card.style.removeProperty("--reveal");
    card.style.removeProperty("--actions");
    for (const el of card.children) {
      if (!(el instanceof HTMLElement) || !el.style.transformOrigin) continue;
      el.style.transformOrigin = el.style.transform = el.style.opacity = el.style.clipPath = "";
    }
  },{once:true});

  const point = (values: number[]) => values.map((n,i)=>i===0 ? width/2+(n-track.width/2)*gain :
    i===1 ? height/2+(n-track.height/2)*gain : n*gain);
  const pixels = (values: number[]) => values.map((n,i)=>(n-(i===0 ? (width-cw)/2 : i===1 ? (height-ch)/2 : 0))*density);
  const faceTarget = point((last.sheets.vertical ?? last.sheets.photo)!);
  const messageTarget = last.sheets.message && point(last.sheets.message);
  // The original desktop track separates vertically. Retain its shared
  // centre of travel, then land each sheet at its measured horizontal slot.
  if (messageTarget) faceTarget[1] = messageTarget[1] = (faceTarget[1]+messageTarget[1])/2;
  function render(ms: number) {
    const {root,joints,sheets} = sample(track.frames,ms);
    const face = point((sheets.vertical ?? sheets.photo)!);
    const [x,y,size] = point(root);
    const alpha = root[5];
    if (alpha>0) {
      // After the paper clears the door, its perforations reveal the box beneath.
      const clear = ms >= 1300;
      canvas.style.zIndex = clear ? "-1" : "0";
      draw([...pixels([x,y,size]),root[3],root[4]],joints,clear ? null : pixels(face),ramp(725,1300,ms));
      shadow.style.transform = `translate(${x}px,${y+size*1.36}px) scale(${size/100})`;
    }
    canvas.style.opacity = shadow.style.opacity = String(alpha);
    const settle = ramp(mobile?1100:1440,mobile?1960:2310,ms);
    const message = sheets.message && point(sheets.message);
    if (message) face[1] = message[1] = (face[1]+message[1])/2;
    front(face,faceTarget,settle);
    back?.(message,messageTarget!,settle);
    if (ms >= track.ctaMs[0]) {
      card.style.setProperty("--actions","auto");
      card.style.setProperty("--reveal",String(ramp(track.ctaMs[0],track.ctaMs[1],ms)));
    }
  }
  render(0);
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return finish();
  card.dataset.opening = "playing";
  const start = performance.now();
  function tick(now: number) {
    if (signal.aborted) return;
    if (now-start >= track.ctaMs[1]) return finish();
    try {
      render(Math.max(0,now-start));
      frame = requestAnimationFrame(tick);
    } catch { finish(); }
  }
  frame = requestAnimationFrame(tick);
}

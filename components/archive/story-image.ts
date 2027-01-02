import type { Journal, Plate } from "./photo-journal";

function loadImage(src: string) {
  const image = new Image();
  image.crossOrigin = "anonymous";
  image.referrerPolicy = "no-referrer";
  image.src = src;
  return image.decode().then(() => image);
}

// Only approved public artwork is fetched. The recipient, sender, capability
// and photo metadata are never arguments to the drawing routine.
export async function storyArtwork(art: Journal["artwork"], photo: Plate) {
  const source = photo.sources?.find(s => s.img_width >= 1080) ?? photo.viewerImage ?? photo.image;
  const [picture, stamp, heading, logo] = await Promise.all([
    loadImage(source.img_url), loadImage(photo.chapter.seal), loadImage(art.postcard.letterhead),
    loadImage(art.wordmark), document.fonts.load('400 40px "Archive Inter"'),
  ]);
  return { picture, stamp, heading, logo };
}

type Context = CanvasRenderingContext2D;
const font = (size: number) => `400 ${size}px "Archive Inter", Inter, sans-serif`;

// Wrap at word boundaries, splitting an unusually long word only if necessary.
// Fit the complete message within the writing area, including manual line breaks.
function writing(ctx: Context, message: string) {
  const safe = message.replace(/(?:https?:\/\/|www\.)\S+|\S+@\S+|\b[\w-]{43}\b|\b[\w.-]+\.[a-z]{2,}(?:\/\S*)?/gi,"…");
  for (let size = 40; size >= 1; size--) {
    ctx.font = font(size);
    ctx.letterSpacing = -size / 100 + "px";
    const lines: string[] = [];
    for (const paragraph of safe.split("\n")) {
      let line = "";
      for (const word of paragraph.split(/(\s+)/)) {
        if (ctx.measureText(line + word).width > 742) {
          if (line) lines.push(line.trimEnd());
          line = "";
        }
        if (!line && !word.trim()) continue;
        for (const char of word) {
          if (ctx.measureText(line + char).width > 742) {
            lines.push(line);
            line = "";
          }
          line += char;
        }
      }
      lines.push(line);
    }
    const spacing = Math.min(60, 240 / lines.length);
    if (spacing < size * 1.2) continue;
    ctx.fillStyle = "#181818";
    ctx.textBaseline = "middle";
    lines.forEach((line, i) => ctx.fillText(line,60,763 + spacing * (i + .5)));
    for (let i = 1; i <= Math.max(3, lines.length); i++) {
      ctx.fillStyle = "#68686861";
      ctx.fillRect(60,761 + i * spacing,742.5,1.75);
    }
    return;
  }
}

// One 1080 × 1920 master, rendered in memory. Both the preview and the file
// come from these same pixels. Never rasterize the reader or its controls.
export async function drawStory(canvas: HTMLCanvasElement, assets: ReturnType<typeof storyArtwork>,
  dark: boolean, message: string | null) {
  const shown = message !== null;
  const [paper, { picture, stamp, heading, logo }] = await Promise.all([
    loadImage(shown ? "/archive/story-message.svg" : "/archive/story-print.svg"), assets,
  ]);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error();
  const height = shown ? 1177 : 930;
  ctx.fillStyle = dark ? "#333333" : "#e1e1df";
  ctx.fillRect(0,0,1080,1920);
  ctx.save();
  ctx.translate(540,shown ? 932 : 942);
  ctx.rotate(-Math.PI / 60);
  ctx.translate(-431.25,-height / 2);
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.drawImage(paper,-height - 25,-15,height + 50,912.5);
  ctx.restore();
  ctx.drawImage(heading,67.5,87.5,215,23.5);
  ctx.drawImage(stamp,660,62.5,135.78,119.46);
  ctx.drawImage(picture,56.25,215,750,500);
  ctx.fillStyle = "#68686873";
  ctx.fillRect(60,height - 167.5,742.5,1.75);
  ctx.drawImage(logo,60,height - 142.5,213.15,65.25);
  if (shown) writing(ctx,message);
  ctx.restore();
  ctx.font = font(27.5);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.letterSpacing = "1.1px";
  ctx.fillStyle = dark ? "#ababab" : "#686868";
  ctx.fillText("Photographs © 2026 Faris Azhar",540,shown ? 1633.5 : 1540.5);
  return new Promise<File>((resolve,reject) => canvas.toBlob(blob => {
    if (!blob) return reject(Error());
    resolve(new File([blob],"The-Archive.png",{type:"image/png"}));
  },"image/png"));
}

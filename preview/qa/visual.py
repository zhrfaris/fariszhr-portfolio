"""Compare original HTML, frozen Index export and local candidate using identical Chromium settings."""

import os, sys, json
from pathlib import Path
from PIL import Image, ImageChops
import numpy as np
from playwright.sync_api import sync_playwright

root = Path(os.getenv("RESULTS", "out/qa"))
root.mkdir(exist_ok=True)
widths = sorted(
    {
        390,
        430,
        820,
        1440,
        *[
            x + d
            for x in (360, 470, 650, 740, 760, 780, 800, 850, 1000, 1024, 1100, 1150)
            for d in (-1, 0, 1)
        ],
    }
)
site = "http://127.0.0.1:3192/"
pages = {
    "studio": "http://127.0.0.1:3191/polish.html",
    "professional-experience": "http://127.0.0.1:3191/ref.html#experience",
    "index-preview": "http://127.0.0.1:3190/index-preview/",
}


def ready(p):
    p.evaluate(
        """async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.getClientRects().length).map(async i=>{i.loading='eager';await i.decode()}));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));for(const a of document.getAnimations()){if(a.effect.getTiming().iterations===Infinity){a.pause();a.currentTime=0}else a.finish()}window.scrollTo(0,0)}"""
    )


def metrics(p):
    return p.evaluate(
        """()=>({overflow:document.documentElement.scrollWidth-innerWidth,text:[...document.querySelectorAll('h1,h2,p,time,figure,img,a')].filter(e=>e.getClientRects().length).map(e=>{let r=e.getBoundingClientRect(),s=getComputedStyle(e);return [e.innerText?.trim(),r.x,r.y,r.width,r.height,s.fontFamily,s.fontSize,s.lineHeight,s.fontWeight]})})"""
    )


def compare(folder):
    a, b = [
        Image.open(folder / (k + ".png")).convert("RGB")
        for k in ("reference", "actual")
    ]
    size = (max(a.width, b.width), max(a.height, b.height))

    def pad(im):
        out = Image.new("RGB", size)
        out.paste(im)
        return out

    diff = ImageChops.difference(pad(a), pad(b))
    n = int(np.any(np.asarray(diff), axis=2).sum())
    diff.save(folder / "diff.png")
    return dict(reference=a.size, actual=b.size, changed=n, bounds=diff.getbbox())


def run(browser, name, w):
    folder = root / name / str(w)
    folder.mkdir(parents=True, exist_ok=True)
    h = {360: 800, 390: 844, 430: 932}.get(w, 900)
    ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    data = []
    for label, url in [("reference", pages[name]), ("actual", site + name + "/")]:
        p = ctx.new_page()
        p.on("pageerror", lambda e: print("ERROR", e, flush=True))
        p.goto(url)
        ready(p)
        p.wait_for_timeout(550)
        data.append(metrics(p))
        p.screenshot(path=folder / (label + ".png"), full_page=True)
        if name == "studio" and label == "reference" and w >= 650:
            p.screenshot(path=folder / "reference-repeat.png", full_page=True)
        p.close()
    ctx.close()
    result = compare(folder)
    if (folder / "reference-repeat.png").exists():
        delta = ImageChops.difference(
            Image.open(folder / "reference.png"),
            Image.open(folder / "reference-repeat.png"),
        )
        result.update(
            referenceRepeatChanged=int(np.any(np.asarray(delta), axis=2).sum()),
            repeatBounds=delta.getbbox(),
        )
    result.update(geometry=data[0] == data[1], overflow=data[1]["overflow"])
    (folder / "metrics.json").write_text(json.dumps(data, ensure_ascii=False))
    print(name, w, result, flush=True)
    return result


def launch(pw):
    return pw.chromium.launch(
        executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium")
    )


if __name__ == "__main__":
    with sync_playwright() as pw:
        b = launch(pw)
        report = {}
        for name in pages:
            if os.getenv("PAGE", name) != name:
                continue
            for w in (
                [390, 768, 897, 1024, 1440] if name == "index-preview" else widths
            ):
                if len(sys.argv) > 1 and str(w) not in sys.argv[1:]:
                    continue
                report[name + "/" + str(w)] = run(b, name, w)
        (root / (os.getenv("PAGE", "results") + ".json")).write_text(
            json.dumps(report, indent=2)
        )
        assert all(
            not r["changed"]
            and r["reference"] == r["actual"]
            and r["geometry"]
            and not r["overflow"]
            for r in report.values()
        )

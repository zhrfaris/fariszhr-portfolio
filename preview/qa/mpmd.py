"""Compare the approved HTML and a local, synthetic CMS build in Chromium."""
import io
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from PIL import Image, ImageChops
from playwright.sync_api import sync_playwright

out = Path(os.getenv("RESULTS", "out/mpmd"))
out.mkdir(parents=True, exist_ok=True)
slug = "one-booking-flow-every-delivery"
case = "/portfolios/" + slug
art = "/case-art/" + slug + "/"
site = "http://127.0.0.1:" + os.getenv("CASE_PORT", "3280")
reference = "http://127.0.0.1:3279/mpmd.html"
widths = list(map(int, sys.argv[1:])) or [
    320, 360, 375, 376, 390, 430, 649, 650, 651, 760, 761, 768, 820,
    1000, 1001, 1024, 1025, 1032, 1100, 1101, 1440, 1600
]
errors = []


def settle(page):
    page.wait_for_load_state("networkidle")
    page.locator(".closing-key").wait_for(state="attached")
    page.evaluate("""async () => {
      for (const i of document.images) i.loading = 'eager';
      await Promise.all([...document.images].map(i => i.decode()));
      await document.fonts.ready;
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    }""")
    page.wait_for_timeout(380)


def check(page, width):
    assert page.locator(".case-banner").is_visible() == (width > 1024)
    assert page.locator(".site-head").is_visible() == (width > 1024)
    assert page.locator(".toc").is_visible() == (width > 650)
    assert page.evaluate("""() => document.documentElement.scrollWidth <= innerWidth
        && document.images.length === 13
        && [...document.images].every(i=> !i.closest('a,button') && i.naturalWidth &&
            (!i.hasAttribute('width') || (i.naturalWidth === +i.getAttribute('width') &&
            i.naturalHeight === +i.getAttribute('height'))))
        && getComputedStyle(document.querySelector('.case-surface')).borderRadius === '0px'
        && getComputedStyle(document.querySelector('.back')).fontWeight === '500'
        && document.querySelectorAll('.toc a').length === 7
        && [...document.querySelectorAll('.toc a')].every(a=> document.querySelector(a.hash))
    """), width
    if width <= 650:
        assert page.evaluate("""() => {
          const [a,b,c] = [...document.querySelectorAll('.metadata > div')].map(e=>e.getBoundingClientRect());
          return a.top===b.top && c.top>a.bottom && b.left-a.right===28 && c.left===a.left;
        }"""), width


def compare(pages, key, full=False):
    images = []
    for label, page in zip(("reference", "actual"), pages):
        data = page.screenshot(full_page=full)
        (out / f"{key}-{label}.png").write_bytes(data)
        images.append(Image.open(io.BytesIO(data)).convert("RGB"))
    a, b = images
    if a.size != b.size:
        errors.append((key, a.size, b.size))
        print(key, a.size, b.size, flush=True)
        return
    diff = ImageChops.difference(a,b)
    changed = sum(np.any(np.asarray(diff.crop((0,y,a.width,min(y+512,a.height)))),axis=2).sum()
                  for y in range(0,a.height,512))
    diff.save(out / f"{key}-diff.png")
    print(key, a.size, "changed pixels", changed, diff.getbbox(), flush=True)
    if changed:
        errors.append((key, changed))


def interactions(pages):
    for p in pages:
        p.set_viewport_size({"width":1440,"height":900})
        settle(p)
        assert p.evaluate("scrollY") == 0
        back = p.locator(".back")
        color = back.evaluate("e=>getComputedStyle(e).color")
        back.hover()
        assert back.evaluate("e=>getComputedStyle(e).color")==color
        assert back.locator("span").evaluate("e=>getComputedStyle(e).textDecorationLine")=="underline"
        p.evaluate("scrollTo({top:150,behavior:'instant'})")
        p.wait_for_timeout(300)
        assert p.evaluate("""()=> {
            const el = document.querySelector('.case-banner');
            const surface = document.querySelector('.case-surface');
            return el.getBoundingClientRect().top===0 && getComputedStyle(el).position==='sticky'
                && +getComputedStyle(el).zIndex < +getComputedStyle(surface).zIndex
                && document.elementFromPoint(720,310).closest('.case-surface')!==null;
        }""")
    compare(pages,"sticky-back-hover")
    for p in pages:
        p.locator('.toc a[href="#testing"]').hover()
        p.wait_for_timeout(450)
        assert p.locator(".nav-label").evaluate_all("els=>els.filter(e=>getComputedStyle(e).opacity==='1').length") == 1
    compare(pages,"progress-hover")
    for p in pages:
        p.locator('.toc a[href="#testing"]').click()
        p.locator('.toc [aria-current][href="#testing"]').wait_for()
        p.wait_for_timeout(1300)
        assert p.locator('.toc [data-passed=true]').count()==3
        p.mouse.move(900,500)
        p.locator('.toc a[href="#testing"]').focus()
        p.keyboard.press("Tab")
        p.wait_for_timeout(400)
        assert p.locator(".toc a:focus-visible").get_attribute("href")=="#findings"
    compare(pages,"keyboard")
    for p in pages:
        p.emulate_media(reduced_motion="reduce")
        assert p.evaluate("getComputedStyle(document.documentElement).scrollBehavior")== "auto"
        p.evaluate("scrollTo(0,document.documentElement.scrollHeight)")
        p.locator('.toc [aria-current][href="#foundation"]').wait_for()
        assert p.locator(".toc [data-passed=true]").count()==6
    compare(pages,"closing")
    for p in pages:
        p.set_viewport_size({"width":820,"height":1100})
        p.locator('.toc a[title="Business context"]').wait_for()
        p.locator(".toc a").first.click()
        p.locator('.toc [aria-current][href="#business"]').wait_for()
        assert p.locator(".toc .nav-label").first.evaluate("e=>getComputedStyle(e).opacity")=="0"
    compare(pages,"tablet-nav")
    print("PASS sticky banner, hover, anchors, keyboard, end of article, compact rail, reduced motion",flush=True)


def test(browser):
    ctx = browser.new_context(base_url=site, viewport={"width":1440,"height":900})
    ctx.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).hostname=="127.0.0.1" else r.abort())
    ref, page = pages = (ctx.new_page(), ctx.new_page())
    for p in pages:
        p.set_default_timeout(9000)
        p.on("pageerror",lambda e: errors.append(str(e)))
    ref.goto(reference)
    page.goto("/studio")
    page.locator(f'a[href="{case}"]').click()
    page.wait_for_url(site+case)
    field = page.locator("#passcode")
    field.wait_for()
    assert "The biggest lesson:" not in page.content() and "/case-art/" not in page.content()
    assert ctx.request.get(art+"banner.webp").status == 403
    assert ctx.request.get(art+"banner.webp?editor=1").status == 404
    field.fill("incorrect")
    field.press("Enter")
    page.locator("#passcode-error").wait_for()
    assert ctx.request.get(art+"figure-01.webp").status == 403
    field.fill("local-case-pass")
    field.press("Enter")
    settle(page)
    assert page.locator(".case-study").count()==1
    assert page.evaluate("""async url=>{
      const res=await fetch(url);
      return res.status===200 && res.headers.get('cache-control').includes('no-store')
    }""",art+"banner.webp")
    assert ctx.request.get("/_next/image",params={"url":art+"banner.webp","w":"640","q":"75"}).status==400
    print("PASS Studio link, lock, wrong and correct passcodes, protected originals",flush=True)
    assert page.evaluate("scrollY") == 0
    for w in widths:
        for p, url in zip(pages, (reference, case)):
            p.set_viewport_size({"width":w,"height":1376 if w==1032 else 900})
            p.goto(url)
            settle(p)
            check(p,w)
        assert page.locator(".body-wrap").text_content()==ref.locator(".body-wrap").text_content()
        compare(pages,str(w),full=w in (390,820,1440))
    interactions(pages)
    page.set_viewport_size({"width":1440,"height":900})
    page.locator(".back").click()
    page.wait_for_url(site+"/studio")
    ctx.clear_cookies()
    page.goto(case)
    field.wait_for()
    assert ctx.request.get(art+"banner.webp").status==403
    page.wait_for_load_state("networkidle")
    ctx.unroute_all(behavior="wait")
    ctx.close()
    print("PASS Back to Studio and relock", flush=True)
    assert not errors, errors


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    test(browser)
    browser.close()

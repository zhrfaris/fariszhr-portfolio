"""Loopback-only acceptance check. Requires Playwright and a disposable local review configuration."""
import argparse
import hashlib
import json
import time
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("packages", type=Path)
parser.add_argument("access", type=Path)
parser.add_argument("--port", type=int, default=3326)
args = parser.parse_args()
base = f"http://127.0.0.1:{args.port}"
access = dict(line.split() for line in args.access.read_text().splitlines())
packages = {
    key: json.loads((args.packages / key / "study.json").read_text()) for key in access
}
records = {k: v["study"]["slug"] for k, v in packages.items()}


def check_site(browser):
    ctx = browser.new_context(base_url=base, reduced_motion="reduce")
    ctx.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).hostname == "127.0.0.1" else r.abort())
    api = ctx.request
    p = ctx.new_page()
    ctx.set_default_timeout(22000)
    for path in ["/", "/photography", "/coming-soon", "/index-preview", "/studio", "/professional-experience"]:
        r = api.get(path)
        assert r.status == 200, path
    assert api.get("/portfolios", max_redirects=0).status == 307
    for path in ["/dashboard", "/login", "/api/auth/session", "/portfolios/unknown", "/api/image/upload"]:
        assert api.get(path).status == 404, path
    p.goto("/index-preview")
    p.locator('a[href="/studio"]').click()
    resume = p.locator(".resume-folder").get_attribute("href")
    assert resume.startswith("https://drive.google.com/file/d/") and resume.endswith("/view")
    p.locator(".experience-note").click()
    p.wait_for_url("**/professional-experience")
    download = p.locator(".experience-cv").get_attribute("href")
    assert download == "https://drive.google.com/uc?export=download&id=" + resume.split("/")[-2]
    p.locator(".experience-back").click()
    p.wait_for_url("**/studio")
    print("PASS landing, photography, placeholders, redirects, Index, Studio, Experience and removed routes")

    for name, slug in records.items():
        ctx.clear_cookies()
        manifest = packages[name]
        package = args.packages / name
        article = "/portfolios/" + slug
        media = "/case-art/" + slug + "/"
        first = next(iter(manifest["files"]))
        locked = api.get(article)
        assert locked.status == 200 and "no-store" in locked.headers["cache-control"]
        flight = api.get(article, headers={"RSC": "1"})
        assert "text/x-component" in flight.headers["content-type"]
        for r in [locked, flight]:
            assert "/case-art/" not in r.text() and manifest["study"]["subtitle"] not in r.text()
            assert "no-store" in r.headers["cache-control"]
        assert slug not in api.get("/sitemap.xml").text()
        assert api.get("/api/post/" + slug + "/post_section").status == 404
        for file in manifest["files"]:
            r = api.get(media + file, headers={"Range": "bytes=0-9"})
            assert r.status == 403 and not r.body()
            r.dispose()
        assert api.head(media + first).status == 403
        assert api.get(media + "editor/" + first).status == 404
        assert api.get(media + first + "?editor=1").status == 404
        assert api.get("/_next/image", params={"url": media + first, "w": "640", "q": "75"}).status == 400
        p.goto("/studio")
        p.locator(f'a[href="{article}"]').click()
        p.wait_for_url("**" + article)
        field = p.locator("#passcode")
        field.wait_for()
        assert "noindex" in p.locator('meta[name=robots]').get_attribute("content")
        field.fill("incorrect")
        field.press("Enter")
        p.locator("#passcode-error").wait_for()
        assert api.get(media + first).status == 403
        field.fill(access[name])
        field.press("Enter")
        p.locator(".case-study").first.wait_for()
        p.wait_for_load_state("networkidle")
        assert p.locator(".case-study").count() == 1
        assert p.locator(".chapter").count() == len(manifest["study"]["chapters"])
        cookie = next(x for x in ctx.cookies() if x["name"] == "__Host-case-" + name)
        assert cookie["secure"] and cookie["httpOnly"] and cookie["sameSite"] == "Lax"
        assert time.time() < cookie["expires"] <= time.time() + 7 * 86400 + 60
        assert "__Host-case-" not in p.evaluate("document.cookie")
        # Chromium honors secure loopback cookies. The separate Playwright
        # HTTP client omits them for HTTP even on the loopback interface.
        def fetch(path, **options):
            return p.evaluate("""async ([path, options]) => {
                const r = await fetch(path, options);
                const buffer = await r.arrayBuffer();
                const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
                const hash = Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
                return [r.status, Object.fromEntries(r.headers), hash];
            }""", [path, options])

        assert fetch(media + "study.json")[0] == 404
        for other, other_slug in records.items():
            if name != other:
                path = next(iter(packages[other]["files"]))
                assert fetch("/case-art/" + other_slug + "/" + path)[0] == 403
        for filename, digest in manifest["files"].items():
            url = media + filename
            status, headers, actual = fetch(url)
            assert status == 200 and headers["cache-control"] == "private, no-store"
            assert actual == digest
            if filename.endswith(".mp4"):
                video = (package / filename).read_bytes()
                # Next strips Content-Length from app route responses. Verify
                # the total from each authenticated 206 Content-Range below.
                head, meta, empty = fetch(url, method="HEAD")
                assert head == 200 and empty == hashlib.sha256(b"").hexdigest()
                assert meta["accept-ranges"] == "bytes" and meta["content-type"] == "video/mp4"
                if "content-length" in meta:
                    assert int(meta["content-length"]) == len(video)
                for header, a, b in [("0-31", 0, 31), ("-41", len(video)-41, len(video)-1),
                                     ("100-", 100, len(video)-1)]:
                    status, hdrs, actual = fetch(url, headers={"Range": "bytes=" + header})
                    assert status == 206 and actual == hashlib.sha256(video[a:b+1]).hexdigest()
                    assert hdrs["content-range"] == f"bytes {a}-{b}/{len(video)}"
                assert fetch(url, headers={"Range": "bytes=999999999-"})[0] == 416
        p.locator(".back").click()
        p.wait_for_url("**/studio")
        ctx.clear_cookies()
        cookie["value"] = cookie["value"][:-1] + ("A" if cookie["value"][-1] != "A" else "B")
        ctx.add_cookies([cookie])
        assert fetch(media + first)[0] == 403
        assert p.evaluate("u=>fetch(u).then(r=>r.text()).then(x=>!x.includes('/case-art/'))", article)
        print("PASS", name, "lock, HTML, RSC, correct and wrong entry, signed cookie, case isolation, back and", len(manifest["files"]), "assets")
    ctx.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium")
    check_site(browser)
    browser.close()

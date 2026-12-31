"""Loopback-only acceptance check. Public mode needs only Playwright. Use disposable credentials for protected fixtures."""
import argparse
import hashlib
import json
import time
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("packages", type=Path, nargs="?")
parser.add_argument("access", type=Path, nargs="?")
parser.add_argument("--port", type=int, default=3326)
args = parser.parse_args()
base = f"http://127.0.0.1:{args.port}"
if bool(args.access) != bool(args.packages):
    parser.error("Specify both private fixture paths or neither")
access = dict(line.split() for line in args.access.read_text().splitlines()) if args.access else {}
root = Path(__file__).resolve().parents[1]
articles = {file.stem: json.loads(file.read_text()) for file in (root / "content/articles").glob("*.json")}
packages = {
    key: json.loads((args.packages / key / "study.json").read_text()) for key in access
}
records = {k: v["study"]["slug"] for k, v in packages.items()}


def check_typography(page, name):
    """Check the rendered editorial roles, excluding embedded demos and screenshots."""
    original = page.viewport_size
    try:
        for width in (1440, 1025, 1024, 761, 760, 651, 650, 390, 375):
            page.set_viewport_size({"width": width, "height": 844})
            mobile = width <= 650
            label = 12.5 if mobile else 11
            value = 12.5 if mobile else 11.5
            body = 12 if mobile else 12.5
            title = 23 if mobile else (26 if width <= 760 else 27)
            roles = {
                ".hero h1": (title, 620, 1.2 if mobile else 1.18),
                ".hero .subtitle": (body, 400, 1.7),
                ".metadata dt": (label, 400, 1.5 if mobile else 1.4),
                ".metadata dd": (value, 550, 1.5),
                ".chapter-head h2": (16 if mobile else 18, 620, 1.4),
                ":is(.story,.case-copy,.principle-copy,.finding-list) > h3": (
                    14 if mobile else 16, 620, 1.45 if mobile else 1.4),
                (
                    ".story > p, .principle-text > p, .case-copy > p, "
                    ".story li, .finding-list li, .decision li"
                ): (body, 400, 1.75),
                ".closing-key": (17.5 if mobile else 20, 620, 1.4),
                ".closing-support": (body, 400, 1.7),
            }
            issues = page.locator(".case-study").evaluate("""(root, roles) => {
                const errors = [];
                for (const [query, [size, weight, leading]] of Object.entries(roles)) {
                    const nodes = root.querySelectorAll(query);
                    if (!nodes.length) errors.push('Missing ' + query);
                    for (const node of nodes) {
                        const s = getComputedStyle(node);
                        if (parseFloat(s.fontSize) !== size || Number(s.fontWeight) !== weight ||
                            Math.abs(parseFloat(s.lineHeight) - size * leading) > 0.05 ||
                            node.scrollWidth > node.clientWidth + 1) {
                            errors.push([query, s.fontSize, s.fontWeight, s.lineHeight]);
                        }
                    }
                }
                return errors;
            }""", roles)
            assert not issues, (name, width, issues)
    finally:
        page.set_viewport_size(original)


def check_public(ctx, p, name, study):
    api = ctx.request
    path = "/" + name
    legacy = "/portfolios/" + study["slug"]
    files = root / "public/case-media" / name
    ctx.clear_cookies()
    for url in [path, legacy]:
        r = api.get(url)
        assert r.status == 200 and r.url == base + path
        assert "set-cookie" not in r.headers and 'id="passcode"' not in r.text()
        assert 'class="case-study"' in r.text() and '/case-art/' not in r.text()
    p.goto("/")
    p.locator(f'a[href="{path}"]').click()
    p.wait_for_url(base + path)
    p.locator(".case-study").first.wait_for()
    assert p.locator(".chapter").count() == len(study["chapters"])
    assert p.locator("#passcode").count() == 0
    check_typography(p, name)
    p.locator(".back").click()
    p.wait_for_url(base + "/")
    for url in [path, legacy]:
        anchor = study["chapters"][3]["id"]
        p.goto(url + "?ref=review#" + anchor)
        p.wait_for_load_state("networkidle")
        p.wait_for_selector('.toc a[aria-current="location"][href="#' + anchor + '"]', state="attached")
        assert p.url == base + path + "?ref=review#" + anchor
        assert 0 <= p.locator("#" + anchor).bounding_box()["y"] <= 125
    for file in files.iterdir():
        url = "/case-media/" + name + "/" + file.name
        r = api.get(url, max_redirects=0)
        assert r.status == 200 and "set-cookie" not in r.headers
        assert r.body() == file.read_bytes()
        r.dispose()
        if file.suffix == ".mp4":
            video = file.read_bytes()
            head = api.head(url)
            assert head.headers["accept-ranges"] == "bytes" and head.headers["content-type"] == "video/mp4"
            for header, a, b in [("0-31", 0, 31), ("-41", len(video)-41, len(video)-1),
                                 ("100-", 100, len(video)-1)]:
                r = api.get(url, headers={"Range": "bytes=" + header})
                assert r.status == 206 and r.body() == video[a:b+1]
                assert r.headers["content-range"] == f"bytes {a}-{b}/{len(video)}"
                r.dispose()
            assert api.get(url, headers={"Range": "bytes=999999999-"}).status == 416
    assert not ctx.cookies()
    print("PASS anonymous article, direct and legacy anchors, Studio navigation and assets", name, len(list(files.iterdir())))


def check_site(browser):
    ctx = browser.new_context(base_url=base, reduced_motion="reduce")
    ctx.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).hostname == "127.0.0.1" else r.abort())
    api = ctx.request
    p = ctx.new_page()
    ctx.set_default_timeout(22000)
    public = ["/", "/index", "/experience"] + ["/" + key for key in articles]
    reserved = ["/archive", "/lab"]
    apex = "https://farisazhar.com"
    for path in public + reserved + ["/" + key for key in records]:
        r = api.get(path, max_redirects=0)
        assert r.status == 200 and "noindex" in r.headers["x-robots-tag"], path
        assert 'name="robots" content="noindex' in r.text()
        expected = apex if path == "/" else apex + path
        assert f'rel="canonical" href="{expected}"' in r.text()
        assert f'property="og:url" content="{expected}"' in r.text()
    directory = api.get("/index?ref=directory", max_redirects=0)
    assert directory.status == 200 and 'href="/archive"' in directory.text()
    assert 'href="/lab"' in directory.text() and 'class="studio-footer"' not in directory.text()
    assert 'class="studio-footer"' in api.get("/", max_redirects=0).text()
    assert "Disallow: /" in api.get("/robots.txt").text()
    urls = api.get("/sitemap.xml").text()
    assert urls.count("<loc>") == len(public)
    for path in public:
        assert f"<loc>{apex}{path}</loc>" in urls
    moves = {"/studio": "/", "/index-preview": "/index", "/portfolio-directory": "/index",
             "/professional-experience": "/experience", "/photography": "/archive",
             "/coming-soon": "/lab", "/portfolios": "/"}
    moves.update({"/portfolios/" + slug: "/" + name for name, slug in records.items()})
    moves.update({"/portfolios/" + item["slug"]: "/" + name for name, item in articles.items()})
    query = "ref=a&ref=b&label=one%20two&nested=%2Findex%3Fx%3D1"
    for old, new in moves.items():
        for suffix in ["", "/"]:
            r = api.get(old + suffix + "?" + query, max_redirects=0)
            assert r.status == (307 if old in ["/coming-soon", "/portfolios"] else 308)
            target = urlsplit(r.headers["location"])
            assert not target.netloc and target.path == new and not target.fragment
            assert parse_qsl(target.query) == parse_qsl(query)
            assert api.get(r.headers["location"], max_redirects=0).status == 200
    retired = ["extend-booking-mid-service", "crypto-staking"]
    for slug in retired:
        assert slug not in urls
        for prefix in ["/portfolios/", "/"]:
            for suffix in ["", "/", "?ref=old"]:
                r = api.get(prefix + slug + suffix, max_redirects=0)
                assert r.status == 404 and "location" not in r.headers, r.url
        for path in public + reserved:
            assert slug not in api.get(path).text()
    for url in ["/dashboard", "/login", "/api/auth/session", "/portfolios/unknown", "/api/image/upload"]:
        assert api.get(url).status == 404, url
    print("PASS canonical pages, preview noindex, sitemap, redirects with duplicate query keys and slashes")
    for path in reserved:
        p.goto("/index")
        p.locator(f'a[href="{path}"]').click()
        p.wait_for_url(base + path)
        p.locator("dialog[open]").wait_for(state="hidden")
        heading = "Assembling The Laboratory." if path == "/lab" else "Work in progress"
        p.get_by_role("heading", name=heading).wait_for()
        assert p.locator('link[rel="canonical"]').get_attribute("href") == apex + path
        assert p.locator('main img').evaluate("img => img.decode().then(() => img.naturalWidth > 0)")
        p.locator('main a[href="/index"]').click()
        p.wait_for_url(base + "/index")
        p.locator('main a[href="/archive"]').wait_for()
        p.locator('main a[href="/lab"]').wait_for()
    p.goto("/")
    with ctx.expect_page() as popup:
        p.locator('.studio-footer a[href="/index"]').click()
    assert p.url == base + "/"
    p = popup.value
    p.wait_for_url(base + "/index")
    p.locator('a[href="/"]').click()
    p.wait_for_url(base + "/")
    resume = p.locator(".resume-folder").get_attribute("href")
    assert resume.startswith("https://drive.google.com/file/d/") and resume.endswith("/view")
    p.locator(".experience-note").click()
    p.wait_for_url(base + "/experience")
    download = p.locator(".experience-cv").get_attribute("href")
    assert download == "https://drive.google.com/uc?export=download&id=" + resume.split("/")[-2]
    p.locator(".experience-back").click()
    p.wait_for_url(base + "/")
    print("PASS Coming Soon, Index round trips, Studio, Experience and retired URLs")

    for url in ["/.env", "/.env.local", "/review.txt", "/access/local.env", "/.git/config",
                "/package.json", "/README.md", "/tests/preview.py", "/backup.tar", "/Origin-QA.zip"]:
        assert api.get(url, max_redirects=0).status == 404, url
    for name, study in articles.items():
        for url in [f"/content/articles/{name}.json", f"/case-media/{name}/study.json",
                    f"/case-art/{study['slug']}/study.json", f"/packages/{name}/study.json"]:
            assert api.get(url, max_redirects=0).status == 404, url
        check_public(ctx, p, name, study)
    for name, slug in records.items():
        ctx.clear_cookies()
        manifest = packages[name]
        package = args.packages / name
        article = "/" + name
        legacy = "/portfolios/" + slug
        media = "/case-art/" + slug + "/"
        first = next(iter(manifest["files"]))
        assert api.get(legacy).url == base + article
        assert "/case-art/" not in api.get(legacy).text()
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
        p.goto("/")
        p.locator(f'a[href="{article}"]').click()
        p.wait_for_url("**" + article)
        field = p.locator("#passcode")
        field.wait_for()
        assert "noindex" in p.locator('meta[name=robots]').get_attribute("content")
        field.fill("incorrect")
        field.press("Enter")
        p.locator("#passcode-error").wait_for()
        assert api.get(media + first).status == 403
        anchor = manifest["study"]["chapters"][3]["id"]
        p.goto(legacy + "?ref=review#" + anchor)
        assert p.url == base + article + "?ref=review#" + anchor
        field.fill(access[name])
        field.press("Enter")
        p.locator(".case-study").first.wait_for()
        p.wait_for_load_state("networkidle")
        assert p.locator(".case-study").count() == 1
        assert p.locator(".chapter").count() == len(manifest["study"]["chapters"])
        p.wait_for_selector('.toc a[aria-current="location"][href="#' + anchor + '"]', state="attached")
        assert p.url == base + article + "?ref=review#" + anchor
        assert 0 <= p.locator("#" + anchor).bounding_box()["y"] <= 125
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
        p.goto(legacy)
        p.locator(".case-study").first.wait_for()
        assert p.url == base + article
        p.locator(".back").click()
        p.wait_for_url(base + "/")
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

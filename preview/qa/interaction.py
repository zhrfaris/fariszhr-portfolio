from visual import launch, sync_playwright, root, pages, site
from urllib.request import urlopen
from urllib.error import HTTPError


def open_page(name, w=1440, touch=False, reduce=False):
    p = b.new_page(
        viewport={"width": w, "height": 900},
        has_touch=touch,
        reduced_motion="reduce" if reduce else "no-preference",
    )
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.goto(site + name + "/")
    p.wait_for_load_state("networkidle")
    return p


def css(loc, prop):
    return loc.evaluate("(el,prop)=>getComputedStyle(el)[prop]", prop)


def check():
    for name in ["studio", "professional-experience", "index-preview"]:
        p = open_page(name)
        links = p.locator("a").evaluate_all('els=>els.map(a=>a.getAttribute("href"))')
        r = b.new_page()
        r.goto(pages[name])
        expected = r.locator("a:visible").evaluate_all(
            'els=>els.map(a=>a.getAttribute("href"))'
        )
        expected = [
            {
                "#experience": "/professional-experience",
                "#": "/studio",
                "/": "/studio",
            }.get(u, "/index-preview" if "index-preview/" in u else u)
            for u in expected
        ]
        assert links == expected, (links, expected)
        for u in links:
            p.keyboard.press("Tab")
            focus = p.locator("a:focus-visible")
            assert focus.count() == 1 and focus.get_attribute("href") == u, u
            assert css(focus, "outlineStyle") != "none", u
        print("PASS links and keyboard", name, len(links), flush=True)
        r.close()
        p.close()
    p = open_page("index-preview")
    p.locator('a[href="/studio"]').click()
    p.wait_for_url(lambda u: u.rstrip("/").endswith("/studio"))
    p.locator(".experience-note").click()
    p.wait_for_url(lambda u: u.rstrip("/").endswith("/professional-experience"))
    p.locator(".experience-back").click()
    p.wait_for_url(lambda u: u.rstrip("/").endswith("/studio"))
    p.go_back()
    p.locator(".experience-cv").wait_for()
    print("PASS index > studio > experience > studio > history back", flush=True)
    p.close()
    for w in [390, 649, 650, 760, 761, 1440]:
        p = open_page("studio", w)
        sheet = p.locator(".resume-sheet.primary")
        initial = css(sheet, "transform")
        p.locator(".resume-folder").hover()
        p.wait_for_timeout(650)
        assert (initial != css(sheet, "transform")) == (w >= 650), w
        if w == 1440:
            p.screenshot(path=root / "folder-hover.png", full_page=True)
        p.locator(".card-main").hover()
        p.wait_for_timeout(500)
        if w == 1440:
            p.screenshot(path=root / "case-hover.png", full_page=True)
        print("PASS pointer", w, flush=True)
        p.close()
    for w in [390, 820]:
        p = open_page("studio", w, True)
        assert not p.evaluate('matchMedia("(hover:hover) and (pointer:fine)").matches')
        p.locator(".experience-note").tap()
        p.wait_for_url(lambda u: u.rstrip("/").endswith("/professional-experience"))
        p.wait_for_load_state("networkidle")
        track = p.locator(".experience-showcase").first
        assert track.evaluate("e=>e.tabIndex") == (0 if w < 650 else -1)
        if w < 650:
            assert (
                css(p.locator(".experience-sticker-track"), "animationDuration")
                == "24s"
            )
            track.evaluate("e=>e.scrollIntoView({block:'center'})")
            c = p.context.new_cdp_session(p)
            for x in range(320, 55, -20):
                c.send(
                    "Input.dispatchTouchEvent",
                    {
                        "type": "touchStart" if x == 320 else "touchMove",
                        "touchPoints": [{"x": x, "y": 450}],
                    },
                )
                p.wait_for_timeout(20)
            c.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
            p.wait_for_timeout(750)
            assert track.evaluate("e=>e.scrollLeft") > 100
            p.screenshot(path=root / "touch.png")
        print("PASS touch", w, flush=True)
        p.close()
    p = open_page("professional-experience", 390, reduce=True)
    assert css(p.locator(".experience-sticker-track"), "animationName") == "none"
    track = p.locator(".experience-showcase").first
    track.evaluate("e=>e.scrollIntoView({block:'center'})")
    p.mouse.move(315, 450)
    p.mouse.down()
    p.mouse.move(65, 450, steps=14)
    assert track.evaluate('e=>e.classList.contains("is-dragging")')
    p.mouse.up()
    p.wait_for_timeout(550)
    assert track.evaluate('e=>e.scrollLeft>100&&!e.classList.contains("is-dragging")')
    p.set_viewport_size({"width": 650, "height": 900})
    p.wait_for_timeout(250)
    assert track.evaluate("e=>e.tabIndex") == -1
    print("PASS reduced motion, mouse drag, release, resize", flush=True)
    p.close()
    for path in (
        "dashboard",
        "api/auth/session",
        "portfolios/one-booking-flow-every-delivery",
        "login",
    ):
        try:
            urlopen(site + path)
            raise AssertionError(path)
        except HTTPError as e:
            assert e.code == 404
    assert not errors, errors
    print("PASS service exclusions and no page errors")


with sync_playwright() as pw:
    errors = []
    b = launch(pw)
    check()

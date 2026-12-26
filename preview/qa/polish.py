"""Check the Studio refinements against the supplied Polish HTML at fixed viewports."""

from visual import compare, launch, metrics, pages, ready, root, site, sync_playwright

sizes = [
    (360, 800),
    (390, 844),
    (430, 932),
    (649, 900),
    (650, 900),
    (760, 900),
    (761, 900),
    (820, 1180),
    (1000, 1280),
    (1023, 1366),
    (1024, 1366),
    (1032, 1376),
    (1366, 1600),
    (1367, 1600),
    (1024, 900),
    (1376, 1032),
    (1440, 900),
]


def check_layout(browser, touch):
    context = browser.new_context(has_touch=touch, device_scale_factor=1)
    pair = [context.new_page(), context.new_page()]
    for p, url in zip(pair, [pages["studio"], site + "studio/"]):
        p.goto(url)
    results = []
    for w, h in sizes:
        if touch and (w, h) not in [
            (390, 844),
            (820, 1180),
            (1032, 1376),
            (1376, 1032),
        ]:
            continue
        key = f"{w}x{h}-{'touch' if touch else 'mouse'}"
        for p in pair:
            p.set_viewport_size(dict(width=w, height=h))
            ready(p)
        pair[0].wait_for_timeout(600)
        left, right = [metrics(p) for p in pair]
        assert left == right and not right["overflow"], key
        assert pair[1].locator("svg.footer-arrow[aria-hidden=true]").count() == 3
        # Capture the footer separately if it falls below the fold.
        for position in ["top", "bottom"]:
            if position == "bottom":
                if pair[0].evaluate(
                    "document.documentElement.scrollHeight<=innerHeight"
                ):
                    continue
                for p in pair:
                    p.evaluate("scrollTo(0,document.documentElement.scrollHeight)")
                pair[1].wait_for_timeout(200)
            folder = root / "responsive" / key / position
            folder.mkdir(parents=True, exist_ok=True)
            for p, label in zip(pair, ["reference", "actual"]):
                p.screenshot(path=folder / (label + ".png"))
            result = compare(folder)
            print(key, position, result, flush=True)
            results.append(result)
        if touch:
            saved = pair[1].locator("article.card.saved")
            before = pair[1].url
            saved.tap()
            assert pair[1].url == before and shadow(saved) != "1"
    context.close()
    return results


def shadow(card):
    return card.evaluate(
        'e=>{const s=getComputedStyle(e,"::after");return s.content==="none" || s.boxShadow==="none" ? "0" : s.opacity}'
    )


def check_motion(browser, reduce):
    p = browser.new_page(
        viewport={"width": 1440, "height": 900},
        reduced_motion="reduce" if reduce else "no-preference",
    )
    p.goto(site + "studio/")
    ready(p)
    saved = p.locator("article.card.saved")
    assert saved.evaluate(
        "e=>e.tabIndex===-1 && !e.closest('a') && !e.querySelector('a, button, [tabindex]')"
    )
    for w in [760, 761, 1032, 1440]:
        p.set_viewport_size(dict(width=w, height=1376 if w == 1032 else 900))
        ready(p)
        p.wait_for_timeout(300)
        for card in [saved, p.locator(".card-main")]:
            card.hover()
            p.wait_for_timeout(550)
            assert (shadow(card) == "1") == (w >= 761), (
                w,
                card,
                shadow(card),
                card.evaluate("e=>e.matches(':hover')"),
            )
    before = p.url
    saved.click()
    assert p.url == before
    content = p.locator(".resume-sheet.primary b")

    def transition():
        return content.evaluate(
            "e=>{const s=getComputedStyle(e);return [s.transitionDuration,s.transitionDelay,s.transitionTimingFunction]}"
        )

    p.locator(".resume-folder").hover()
    assert transition()[:2] == (["0s", "0s"] if reduce else ["0.3s", "0.045s"])
    if not reduce:
        assert transition()[2] in ("ease", "cubic-bezier(0.25, 0.1, 0.25, 1)")
    p.wait_for_timeout(600)
    assert content.evaluate("e=>getComputedStyle(e).opacity") == "1"
    p.mouse.move(1, 1)
    assert transition()[:2] == (["0s", "0s"] if reduce else ["0.22s", "0s"])
    p.wait_for_timeout(550)
    assert content.evaluate("e=>getComputedStyle(e).opacity") == "0"
    print("PASS saved card and resume, reduced motion", reduce, flush=True)
    p.close()


with sync_playwright() as pw:
    browser = launch(pw)
    checks = check_layout(browser, True) + check_layout(browser, False)
    check_motion(browser, False)
    check_motion(browser, True)
    assert all(r["changed"] == 0 and r["reference"] == r["actual"] for r in checks)

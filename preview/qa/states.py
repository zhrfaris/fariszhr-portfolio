from visual import launch, sync_playwright, root, pages, site, ready, compare

with sync_playwright() as pw:
    browser = launch(pw)
    checks = []
    for name, selectors in [
        (
            "studio",
            [
                ".experience-note",
                ".resume-folder",
                ".card-main",
                ".card.saved",
                ".card.atlas",
            ],
        ),
        ("professional-experience", [".experience-cv", ".experience-back"]),
        ("index-preview", ["nav a:first-child"]),
    ]:
        for label, url in [("reference", pages[name]), ("actual", site + name + "/")]:
            # Start each interaction from rest, without a preceding hover-out transition.
            for s in selectors:
                p = browser.new_page(viewport={"width": 1440, "height": 900})
                p.goto(url)
                ready(p)
                p.wait_for_timeout(500)
                folder = root / "hover" / name / s.replace(":", "-")
                folder.mkdir(parents=True, exist_ok=True)
                p.locator(s).hover()
                p.wait_for_timeout(700)
                p.evaluate(
                    "async()=>{await Promise.all(document.getAnimations().map(a=>a.finished))}"
                )
                p.wait_for_timeout(150)
                assert p.locator(s).evaluate("e=>e.matches(':hover')")
                p.screenshot(path=folder / (label + ".png"), full_page=False)
                if label == "actual":
                    result = compare(folder)
                    print(s, result, flush=True)
                    checks.append(result)
                p.close()
    for w, touch in [
        (390, False),
        (740, False),
        (741, False),
        (1024, True),
        (1440, False),
    ]:
        p = browser.new_page(viewport={"width": w, "height": 900}, has_touch=touch)
        p.goto(site + "index-preview/")
        ready(p)
        link = p.locator("nav a").first
        link.hover()
        p.wait_for_timeout(500)
        ready(p)
        opacity = link.locator('[class*="exploded"]').evaluate(
            "e=>getComputedStyle(e).opacity"
        )
        assert opacity == ("1" if w > 740 and not touch else "0"), (w, opacity)
        print("PASS Index hover", w, touch, flush=True)
        p.close()
    assert all(r["changed"] == 0 and r["actual"] == r["reference"] for r in checks)

import json
from visual import launch, sync_playwright, root, pages, site, ready, compare

# Supplement full-page captures with fixed viewport shots. Keep the exact raw comparisons.
with sync_playwright() as pw:
    browser = launch(pw)
    checks = []
    for name in ["studio", "professional-experience"]:
        report = json.loads((root / (name + ".json")).read_text())
        ctx = browser.new_context()
        pair = [ctx.new_page(), ctx.new_page()]
        for p, url in zip(pair, [pages[name], site + name + "/"]):
            p.goto(url)
        for key, row in report.items():
            if not row["changed"]:
                continue
            w = int(key.split("/")[1])
            folder = root / "viewports" / key
            folder.mkdir(parents=True, exist_ok=True)
            for p in pair:
                p.set_viewport_size(dict(width=w, height=800 if w == 360 else 900))
            for p in pair:
                ready(p)
            pair[1].wait_for_timeout(650)
            for y in ([0, 500] if w <= 360 else [0]):
                for p in pair:
                    p.evaluate("(y)=>window.scrollTo(0,y)", y)
                pair[0].wait_for_timeout(300)
                path = folder / str(y)
                path.mkdir(exist_ok=True)
                for p, label in zip(pair, ["reference", "actual"]):
                    p.screenshot(path=path / (label + ".png"))
                result = compare(path)
                print(key, y, result, flush=True)
                checks.append(result)
        ctx.close()
    assert all(r["changed"] == 0 and r["actual"] == r["reference"] for r in checks)

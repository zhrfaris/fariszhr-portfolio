"""Check the two footer annotations approved after the Polish HTML handoff."""

from visual import launch, ready, root, site, sync_playwright


def state(link):
    return link.evaluate(
        """link => {
          const style = getComputedStyle(link);
          const arrow = link.querySelector('svg');
          return {
            color: style.color,
            stroke: getComputedStyle(arrow.querySelector('path')).stroke,
            opacity: style.opacity,
            decoration: style.textDecorationLine,
            thickness: style.textDecorationThickness,
            viewBox: arrow.getAttribute('viewBox'),
            rect: link.getBoundingClientRect().toJSON(),
          };
        }"""
    )


with sync_playwright() as pw:
    browser = launch(pw)
    for width, height, touch in [
        (390, 844, True),
        (649, 900, False),
        (650, 900, False),
        (1032, 1376, True),
        (1600, 775, False),
    ]:
        page = browser.new_page(
            viewport={"width": width, "height": height}, has_touch=touch
        )
        page.goto(site + "studio/")
        ready(page)
        footer = page.locator("footer.studio-footer")
        footer.scroll_into_view_if_needed()
        links = footer.locator("a").all()
        assert len(links) == 3
        for link in links:
            page.mouse.move(1, 1)
            before = state(link)
            assert before["viewBox"] == "4 4 16 16"
            assert before["decoration"] == "none"
            assert before["color"] == before["stroke"]
            link.hover()
            page.wait_for_timeout(200)
            expected = before.copy()
            if not touch and width >= 650:
                expected.update(decoration="underline", thickness="1px")
            assert state(link) == expected, (width, link.inner_text())
            page.mouse.move(1, 1)
            assert state(link) == before
        print("PASS footer", width, "touch" if touch else "mouse", flush=True)
        page.close()

"""Exercise the article fixture through the local Pages build and a real browser.

Start `docker compose up` in the portfolio and run this with Python Playwright.
Use `--channel chrome` for installed Chrome, or install Playwright's Chromium.
"""

import argparse
from urllib.parse import unquote, urlsplit

from playwright.sync_api import expect, sync_playwright


def check_markdown(article):
    for selector in [
        "h1", "h2", "h3", "h4", "h5", "h6", "em", "strong", "del", "kbd",
        "mark", "sub", "sup", "hr", "br", "ol ul", "blockquote blockquote",
        "dl dd", "abbr[title]", "pre.highlight code .kd", "a[href^='mailto:']",
    ]:
        assert article.locator(selector).count(), f"Missing rendered {selector}"

    tasks = article.locator("input.task-list-item-checkbox")
    expect(tasks).to_have_count(2)
    expect(tasks.first).to_be_checked()
    expect(tasks.last).not_to_be_checked()
    for checkbox in tasks.all():
        expect(checkbox).to_be_disabled()

    assert article.locator("table th").evaluate_all(
        "cells => cells.map(cell => getComputedStyle(cell).textAlign)"
    ) == ["left", "right", "center"]
    assert article.locator("img").first.evaluate("image => image.naturalWidth > 0")
    assert article.locator(".footnotes a").evaluate_all(
        "links => links.length === 2 && links.every(link => "
        "document.getElementById(decodeURIComponent(link.hash.slice(1))))"
    )

    expect(article.locator(".markdown-alert-title")).to_have_text(
        ["Note", "Tip", "Important", "Warning", "Caution"]
    )
    expect(article.locator(".article-math-inline math")).to_have_count(1)
    expect(article.locator(".article-math-block math")).to_have_count(2)
    expect(article.locator("math")).to_have_count(4)
    expect(article.get_by_text(r"\(x\)", exact=True)).to_be_visible()

    diagram = article.locator(".diagram-figure")
    expect(diagram.locator("svg")).to_be_visible(timeout=15_000)
    diagram.locator("summary").focus()
    diagram.locator("summary").press("Enter")
    expect(diagram.locator("pre")).to_be_visible()
    diagram.locator("summary").press("Enter")

    disclosure = article.get_by_text("Log excerpt", exact=True)
    disclosure.click()
    expect(article.locator("details[open] strong")).to_have_text("committed")
    disclosure.click()


def check_index(page):
    index = page.locator(".article-index")
    links = index.locator("a")
    assert links.evaluate_all(
        "links => links.length > 1 && links.every(link => "
        "document.getElementById(decodeURIComponent(link.hash.slice(1))))"
    )
    assert index.locator("ol ol ol ol ol").count(), "Missing nested subsections"

    duplicates = index.get_by_role("link", name="Café 東京", exact=True)
    expect(duplicates).to_have_count(2)
    assert duplicates.first.get_attribute("href") != duplicates.last.get_attribute("href")
    duplicates.last.click()
    expect(duplicates.last).to_have_attribute("aria-current", "location")
    assert unquote(urlsplit(page.url).fragment) == "café-東京-1"

    for width in (1440, 1024, 943, 832, 831, 760, 390, 320):
        page.set_viewport_size({"width": width, "height": 800})
        expect(index.locator("details")).to_have_js_property("open", width >= 832)
        if width >= 832:
            reading_column = page.locator(".project-article").bounding_box()
            assert index.bounding_box()["x"] >= reading_column["x"] + reading_column["width"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            f"Page overflow at {width}px"
        )

    index.locator("summary").focus()
    index.locator("summary").press("Enter")
    target = index.locator('a[href="#tables-and-code"]')
    target.click()
    expect(index.locator("details")).not_to_have_attribute("open", "")
    expect(target).to_have_attribute("aria-current", "location")


def check_preview(url, channel):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel=channel)
        page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.goto(url, wait_until="networkidle")
        assert response and response.ok, f"Start the local Jekyll preview at {url}"
        article = page.locator("article.project-article")
        check_markdown(article)
        check_index(page)
        assert not errors, errors

        plain = browser.new_context(java_script_enabled=False).new_page()
        plain.goto(url)
        expect(plain.locator("article pre code.language-mermaid")).to_be_visible()
        expect(plain.locator("article .footnotes")).to_be_visible()
        browser.close()


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--url", default="http://127.0.0.1:4327/markdown-preview/")
    args.add_argument("--channel", help="Installed browser channel, such as chrome")
    options = args.parse_args()
    check_preview(options.url, options.channel)
    print("Markdown rendering, section navigation and responsive layout passed.")

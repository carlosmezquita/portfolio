# Writing project articles

Add a Markdown file under `projects/` and start it with a single `# Title`. GitHub Pages uses the title for the article list and browser tab. No front matter or manual registration is required.

- Use `projects/<project>/index.md` for the project's main article. Its URL is `/projects/<project>/`. A folder must have only one index source. When converting an existing hand-written page, replace its `index.html`.
- Add `projects/<project>/notes.md` for another article at `/projects/<project>/notes.html`. Articles in the same folder link to one another. Every article also appears in the [project article index](./).
- Keep images beside the article or in a subdirectory. For example, `![Dining room table plan](images/tables.png)` loads `images/tables.png` relative to the article. Link between Markdown sources using paths such as `[Booking notes](notes.md)`.
- Use a fenced `mermaid` block for diagrams. Set `accTitle` for the visible figure caption and `accDescr` for its screen-reader description. The article loads the bundled renderer on demand and keeps the Markdown diagram available under “Diagram source”.

````markdown
# How table holds work

![Dining room table plan](images/tables.png)

```mermaid
sequenceDiagram
    accTitle: Staff checks for an available table
    participant Staff
    participant Bookings
    Staff->>Bookings: Check availability
    Bookings-->>Staff: Available tables
```
````

## Section navigation

Write the article title with `#`, main sections with `##` and subsections with `###` through `######`. With two or more section headings, the page builds an **On this page** index. It sits beside the article on wide screens and opens from a compact control on phones. Links use the heading IDs from the Pages build, including the distinct IDs for repeated headings.

To omit one heading from the index, put `{: .no_toc}` on the line directly after it. To omit the whole index, set `section_index: false` in the article’s YAML front matter.

## Formatting an article

The site uses GitHub Pages’ **Kramdown GFM** parser. These formats work in the existing publishing flow.

| Content | How to write it |
| --- | --- |
| Prose and links | Use emphasis, bold, strikethrough, inline code, reference links, angle-bracket autolinks, hard breaks and horizontal rules. |
| Lists and quotations | Nest numbered or bulleted lists, use `- [x]` and `- [ ]` for checklists, and use `>` for quotes. |
| Callouts | Start a quote with `> [!NOTE]` on its own line, then continue with quoted content. The other labels are `TIP`, `IMPORTANT`, `WARNING` and `CAUTION`. |
| Tables | Use pipe tables. Set column alignment with `:---`, `:---:` or `---:` in the separator row. Wide tables scroll inside the reading column. |
| Code and diagrams | Add a language such as `typescript` or `sql` to a code fence for syntax highlighting. Use `mermaid` for diagrams. |
| Equations | For inline TeX, write `The cost is $$n^2$$ operations.` For display math, put each `$$` delimiter on its own line or use a `math` fence. Equations render as native MathML. |
| Figures and disclosures | Use Markdown images with descriptive alt text, or HTML `<figure>` and `<figcaption>` for a caption. Use `<details markdown="1">` with a `<summary>` to put formatted Markdown inside a disclosure. |
| Notes and definitions | Use `[^name]` with a matching `[^name]: …` footnote, a term followed by `: Definition` on the next line, or `*[API]: Application programming interface` for an abbreviation. |
| Inline HTML | Use `<kbd>`, `<mark>`, `<sub>` and `<sup>` for keys, highlights and scientific notation. |

If an article shows Liquid template syntax, wrap that example in Jekyll’s `{% raw %}` and `{% endraw %}` tags so the build preserves it.

## Local preview

From the portfolio root, run `docker compose up`. Open the [article index](http://127.0.0.1:4327/projects/) or compare the [formatting sample](http://127.0.0.1:4327/markdown-preview/) with its [Markdown source](../_examples/article-markdown.md). Save an article and refresh after Jekyll rebuilds. The Docker preview includes the sample through `_config.preview.yml`. GitHub Pages builds the published articles from `main` using `_config.yml`.

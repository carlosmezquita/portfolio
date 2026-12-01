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

From the portfolio root, run `docker compose up` and open [the local article index](http://127.0.0.1:4327/projects/). Save a Markdown file and refresh after Jekyll rebuilds. Stop the preview with `docker compose down`. The published site uses the existing GitHub Pages build from `main`.

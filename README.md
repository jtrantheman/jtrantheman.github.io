# jtrantheman.github.io

Personal portfolio of **Justin Tran**, full stack data scientist and software engineer at TENICA Global Solutions.

**Live site:** https://jtrantheman.github.io/

## Preview locally

Pages are loaded from `templates/` with `fetch()`, which browsers block for files opened directly from disk. Serve the folder over http instead:

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Then open http://127.0.0.1:8765. Press Ctrl+C to stop the server. After editing, hard refresh with Ctrl+F5 to skip the cache.

## How it's built

Plain HTML, CSS and JavaScript. No build step or framework; GitHub Pages serves the files as they are.

| File | What it does |
|---|---|
| `index.html` | Header, tabs, footer, command menu, and the page metadata (title, share tags, icons). |
| `app.js` | Hash router that loads `templates/<page>.html` into the page, plus the tabs, page transitions, Ctrl+K menu, project filters and card expansion, skill search and the background network. |
| `project-art.js` | The animated drawing behind each open project card. |
| `styles.css` | All styles. Colors and sizes are CSS variables at the top. |
| `templates/` | One file per tab (`home`, `about`, `experience`, `projects`, `skills`, `resume`, `contact`) and `Resume.pdf`. |
| `og-image.png` | Preview image shown when the link is shared. |
| `favicon-*.png`, `apple-touch-icon.png` | Browser tab and home-screen icons. |
| `robots.txt`, `sitemap.xml` | For search engines. |

## Common edits

- **Change a page's text:** edit its file in `templates/`.
- **Update the resume:** replace `templates/Resume.pdf`, keeping the file name.
- **Add a project:** copy an `<article class="... project">` block in `templates/projects.html`, give its details `<div>` a new `id="d-<name>"`, and update the counts on the filter buttons. Link to it from anywhere with `#projects/<name>`. To give it a background drawing, add a scene named `<name>` in `project-art.js`.
- **Add a tab:** add a link in the `<nav>` in `index.html`, add the page name to `ORDER` and `TITLES` in `app.js`, and create `templates/<page>.html`.

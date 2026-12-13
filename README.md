# <img src="site/_static/koskari-icon.svg" height="42" align="top" alt=""> koskari.org

Source for the [koskari.org](https://koskari.org/) website. The Koskari
language itself lives in the
[koskari](https://github.com/koskari-lang/koskari) repository, which
also builds the documentation served at docs.koskari.org.


## Building

Requires Python 3.11 or newer and make.

```bash
make site       # build into build/html
make preview    # build, then serve at http://127.0.0.1:8000/
make clean      # remove build output
make purge      # remove build output and .venv
```

The first build creates `.venv` and installs the pinned packages from
`requirements.txt`. The koskari requirement there names a release
series, such as the 0.3.0 pre-releases, and each build highlights the
samples with the newest snapshot in it. The landing and try pages show
the series (0.3.0-dev), not the snapshot, so they need rebuilding only
when the series moves on, by changing that line.

The interactive page at `/try/` installs `koskari[repl]` from PyPI in the
browser, taking the newest snapshot of the same series each time it
loads, so it needs a snapshot of that series to carry a Pyodide wheel.
An existing `.venv` keeps the snapshot it was built with: run
`make purge` to pick up a newer one locally. To work ahead of a release,
point `KOSKARI_WHEEL` at a wheel built by `make wheel-pyodide` in the
koskari repository, and the build serves it beside the page:

```bash
KOSKARI_WHEEL=/path/to/koskari-...-wasm32.whl make preview
```


## Layout

- `site/conf.py` -- Sphinx configuration
- `site/_templates/index.html` -- the landing page, rendered as a Sphinx
  additional page
- `site/samples/` -- the sample programs shown on the landing page
- `site/_templates/try.html`, `site/_static/try/` -- the interactive
  examples page: an xterm.js terminal, with the Koskari session in a Web
  Worker running Pyodide
- `site/_ext/samples.py` -- Sphinx extension that highlights the samples
  with the lexer from the pinned koskari package and supplies the
  release version shown on the landing page
- `site/*.md` -- Markdown pages, rendered through the theme layout
- `site/_themes/koskari/` -- the theme: page layout and stylesheets.
  `style.css` carries the tokens and landing-page components;
  `site.css` holds the additions for other pages
- `site/_static/` -- the Koskari mark, as SVG and PNG
- `site/_extra/` -- copied verbatim to the site root: `CNAME`,
  `.nojekyll`, `robots.txt`, `llms.txt`, and `.well-known/`


## Agent discovery

- `/llms.txt` summarizes the language for language models and points to
  the MCP server at `https://corpus.koskari.org/mcp`.
- `/.well-known/ai-catalog.json` is an
  [AI Catalog](https://github.com/Agent-Card/ai-catalog) carrying the
  [MCP Server Card](https://github.com/modelcontextprotocol/experimental-ext-server-card)
  for that server inline.


## Publishing

`.github/workflows/deploy_site.yml` builds the site on every push and
pull request. Pushes to `master` deploy the build to GitHub Pages. The
repository's Pages source must be set to GitHub Actions.


## License

The site and its assets are licensed under the GNU General Public
License v3. See [LICENSE](LICENSE).

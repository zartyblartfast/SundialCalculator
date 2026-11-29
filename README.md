# Sundial Calculator

This static preview validates input only. Conventional sundial, hypothetical flat-Earth sundial, and gnomon results are unavailable pending approved scientific validation. The preview does not calculate angles, draw diagrams, or provide dimensions.

## Preview locally

From the repository root, using an existing Python 3 installation:

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000/`. Stop the server with Ctrl+C. No build or dependency installation is needed.

The defaults are latitude 20°, diameter 260, Northern hemisphere, and Numbers. Both numeric controls accept fractions. A slider change updates its number field immediately. To apply a typed value, press Enter or leave the field. Invalid edits are flagged inline and leave the slider at its last valid value.

## Run regression tests

From the repository root, using an existing Node.js 22 or newer installation:

```sh
node --test
```

No package installation or server is needed. The tests check the static shell and exercise its input handlers against a minimal DOM harness; they do not replace browser checks of native keyboard behavior, accessibility, asset requests, or layout.

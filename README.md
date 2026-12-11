# Tile Generation

Sketch a shape and find the closest shape that tiles the plane.

- `index.html`: the generator (draw or upload, fit, decorate, save, export)
- `understanding/`: which shapes tile, with named tilings and the 81 isohedral types
- `src/pad.js`: drawing pad, outline tracing and tracing a picture by hand
- `src/fit.js`: fits every isohedral type to an outline
- `src/named.js`: named tilings with explicit coordinates
- `src/render.js`: SVG drawing
- `lib/tactile.js`: Craig Kaplan's Tactile library (BSD 3-clause, see `lib/TACTILE-LICENSE`)

Plain HTML and ES modules with relative paths, so there is no build step.
Serve the folder with any static server, for example:

```bash
python3 -m http.server 8770
```

# Soccer Training

Kids soccer training web app (static: HTML/CSS/JS + drill videos).

Recovered from the live Railway nginx container and checked into this private repo.

## Local preview

```bash
cd public && python3 -m http.server 8080
```

Open http://localhost:8080

## Docker

```bash
docker build -t soccer-training .
docker run --rm -p 8080:8080 -e PORT=8080 soccer-training
```

The image listens on `$PORT` (default 8080), matching the previous Railway deploy.

## Layout

- `public/` — static site (`index.html`, `app.js`, `app.css`, `drills.json`, `icon.png`, `videos/`)
- `nginx.conf` — nginx server block (SPA fallback + long cache for assets)
- `Dockerfile` — `nginx:alpine` with PORT-aware entrypoint

The drill videos in `public/videos/` are ordinary Git files. A checkout does not need Git LFS.

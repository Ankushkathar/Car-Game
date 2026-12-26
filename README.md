# Traffic Dash 3D

A lightweight 3D highway traffic-dodging game built with vanilla HTML, CSS, JavaScript, Three.js, and Web Audio API.

## Controls

- **Steer**: `Arrow Left` / `Arrow Right` or `A` / `D` (mobile: on-screen steering buttons or tap left/right side of screen)
- **Pause / Resume**: `P` or `Esc`
- **Restart**: `R`
- **Mute / Unmute**: `M`

## Run with Docker (Optimized Nginx)

```bash
docker build -t traffic-dash .
docker run -d -p 8081:80 --name traffic-dash traffic-dash
```

Open `http://localhost:8081`. Health endpoint is available at `http://localhost:8081/health`.

## Run locally with Node.js

```bash
npm install
npm start
```

Open `http://localhost:3000`. The browser needs internet access to load Three.js and Google Fonts.

# Jetways

A 3D open-world **10v10 Fighter Jet Aerial Combat Game & Wavefront `.OBJ` Studio** built with Three.js and Vite.

## Features
- **10 vs 10 AI Dogfight Battle**: Fly as **Blue Squadron** alongside 9 AI wingmen against 10 **Red Squadron** enemy jets across a 6.4 km open world (5-minute timed match, 5 missile hits = destruction & respawn).
- **3 Flyable Fighter Jets**: `XF-22 Raptor`, `VF-14 Tomcat` (dynamic swing-wing), and `EF-2000 Typhoon` (active canards) with distinct Blue vs. Red team liveries and metallic Nano Banana PBR textures.
- **Cinematic Combat FX**: Rail-dropping homing missiles with smoke contrail ribbons, cannon lead-aim pip, directional incoming-fire indicator, and slow-motion Kill-Cam on kills.
- **Adaptive Controls**: Automatically activates **Mobile Touch Joystick & Action Buttons** on touch devices and **Keyboard + Mouse Controls** on desktop.
- **Separate `.OBJ` Export Studio**: Download the open world or each fighter jet individually as clean Wavefront `.obj` (+ `.mtl`) files.

## Development & Build
```bash
npm install
npm run dev          # Local dev server (http://localhost:5173)
npm run build        # Builds static HTML/CSS/JS to dist/
npm run build:pages  # Builds static HTML/CSS/JS to docs/ for GitHub Pages
```

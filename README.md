# Voxel Empires

A voxel-style, isometric real-time strategy game inspired by classic ancient-era RTS games, built with [three.js](https://threejs.org/). All models, icons and sounds are generated procedurally at run time; there are no external assets.

## Running

The game is fully static. Serve the folder with any static web server (ES modules don't load from `file://`):

```sh
python -m http.server 8000
# or
npx serve .
```

Then open <http://localhost:8000/>. three.js is vendored in `vendor/`, so no build step or internet connection is required. The folder can be deployed as-is to any static host (GitHub Pages, Netlify, S3, and so on).

## Game features

- **Mode:** Deathmatch. Destroy every enemy unit and building, or keep a completed Wonder standing until its countdown ends.
- **Players:** 2–4 players: you plus up to 3 computer opponents (Easy/Moderate/Hard), each with a unique colour and an optional team.
- **Civilizations:** Greek and Egyptian, each with its own architecture (changing with the age), bonuses and tech tree.
- **Ages:** Stone, Tool, Bronze and Iron, with the full unit, building and technology roster (see `js/data.js`).
- **Maps:** procedurally generated Inland, River Crossing (with fordable shallows) or Team Islands maps, in sizes from Small to Very Large.
- **Options:** starting resources (Low to Deathmatch), starting age, population limit (up to 250) and game speed.

## Controls

| Action | Input |
| --- | --- |
| Select / box select / add to selection | Left click / drag / Shift |
| Select all of a type on screen | Double-click |
| Move, attack, gather, build, board transport | Right click |
| Set rally point | Right-click with a building selected |
| Scroll camera | Screen edges, arrow keys, middle-mouse drag, minimap |
| Zoom | Mouse wheel |
| Command buttons | `Q W E R T` / `A S D F G` / `Z X C V B` |
| Control groups | `Ctrl+1..9` to assign, `1..9` to select (double-tap to centre) |
| Town Center / idle villager / centre on selection | `H` / `.` / `Space` |
| Delete | `Delete` |
| Pause / scores / menu | `F3` / `F4` / `F10` or `Esc` |

## Code layout

| File | Purpose |
| --- | --- |
| `js/data.js` | Units, buildings, technologies, ages, civilizations |
| `js/map.js` | Procedural map generation and terrain meshing |
| `js/game.js`, `js/sim.js`, `js/commands.js`, `js/player.js` | Simulation: entities, orders, combat, economy, production |
| `js/ai.js` | Computer opponents |
| `js/models.js`, `js/rigs.js` | Voxel building models and IK box-rig units |
| `js/fx.js` | Particle debris, explosions, projectile trails |
| `js/input.js`, `js/hud.js`, `js/icons.js`, `js/audio.js`, `js/main.js` | Camera, input, HUD, procedural icons and sounds, bootstrap |

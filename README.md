# Apex GP

A single-seater racing game for **Roblox** with four real circuits: Albert Park
(Melbourne), Monza, Circuit of the Americas (Austin) and Spa-Francorchamps.
Players meet in a walkable paddock hub, walk into a circuit's garage and drive
the starter car: no ERS, no DRS, just a car that handles. Lap times, sector
times and a best-lap ghost are saved, and each garage has its own leaderboard.

```
roblox/     the Roblox game (Rojo project, Luau)       <- the game
blender/    Blender scripts: circuits, car, props, car export for Roblox
web/        the earlier browser prototype (three.js), kept for reference
```

## Play it in Roblox Studio

**Quickest:** open `roblox/build/ApexGP.rbxlx` in Roblox Studio and press Play.

**From source, with live sync:** install [Rojo](https://rojo.space) 7.x and its
Studio plugin, then:

```bash
cd roblox
```

```bash
rojo serve
```

Connect from the Rojo plugin in Studio. To rebuild the place file instead:

```bash
rojo build default.project.json -o build/ApexGP.rbxlx
```

### Saving lap records

Records use DataStores, which only work in a published experience:

1. File > Publish to Roblox.
2. Game Settings > Security > turn on **Enable Studio Access to API Services**
   (only needed for testing saves in Studio).

Without that the game still runs; records then live in server memory and are
lost when the server shuts down (the server log says so).

### Sounds (optional)

The game ships silent. Put audio asset ids from the Creator Store into
`Config.Sounds` in `roblox/src/shared/Config.luau`:

```lua
Config.Sounds = {
	Engine = "rbxassetid://...",    -- a looping engine note, pitched by rpm
	Skid = "rbxassetid://...",      -- looping tyre squeal
	Impact = "rbxassetid://...",    -- wall hit
	LightBeep = "rbxassetid://...", -- start lights
}
```

### Using the Blender car (optional)

The game builds the car from parts, so it works with nothing imported. For the
smoother Blender model:

1. In Studio: File > **Import 3D**, choose `roblox/assets/ApexCar.fbx`.
2. Rename the imported Model to **`ApexCarMesh`** and move it into **ReplicatedStorage**.

The game finds the four `wheel_FL/FR/RL/RR` groups, works out the car's
orientation and scale from them, colours `body_paint` / `body_accent` with each
player's livery and spins and steers the wheels. If anything about the import
does not fit, it logs a warning and falls back to the part-built car. To
regenerate the file:

```bash
python blender/export_roblox_car.py
```

(or `blender -b -P blender/export_roblox_car.py`; 25 meshes, about 23k
triangles in total, each well under Roblox's per-mesh limit.)

## How to play

Spawn in the paddock, walk to one of the four garages and hold **E** (or tap
**Race**) on the glowing pad. The garage walls show the circuit map, facts and
its top 10 lap times.

| Action | Keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Throttle / brake | W / S (or arrows, Space) | R2 / L2 | GO / BRAKE |
| Steer | A / D (or arrows) | left stick | ◀ ▶ |
| Gear up / down (manual gears) | E / Q | R1 / L1 | + / − |
| Camera (chase, far, T-cam, cockpit) | C | Y | CAM |
| Back on track | R | X | ↺ |
| Best-lap ghost on/off | G | Select | pause menu |
| Pause: assists, camera, restart, paddock | P or Tab | Start | II |

Laps run from a standing start behind five red lights. Cutting the track
(all four wheels off) invalidates the lap. The pause menu toggles traction
control, ABS, automatic gears, steering assist and the ghost; the choices are
saved per player.

## How it works

* **Server** (`roblox/src/server`): builds the paddock hub from parts, handles
  the garage prompts, keeps player records in DataStores, checks submitted laps
  (minimum time for the lap length, sector sums, a real-time interval between
  laps), keeps OrderedDataStore leaderboards and relays car poses between
  players on the same circuit.
* **Client** (`roblox/src/client`): when a player enters a circuit their
  avatar is removed and the circuit is built locally from parts (10–16k
  parts, a few seconds behind a loading screen) far from the hub. The car
  physics run on the client at 240 Hz; other players on the same circuit
  appear as their liveried cars, interpolated from 15 Hz pose updates.
* **Shared** (`roblox/src/shared`): circuit data, car physics (bicycle model
  with a simple tyre model, gearbox and assists), timing session, autopilot,
  part builders for the car, circuits and hub, GUI helpers.

The circuits come from real centreline and track-width data. The Blender
pipeline (`blender/build_track.py`) turns them into track layouts with
approximate real elevation changes, kerbs, run-off, barriers, grandstands, pits and landmarks, and
`roblox/tools/export_tracks.py` packs that into the Luau modules in
`roblox/src/shared/Tracks/`.

## Tests (offline, with Lune)

Nothing here needs Studio: the tests run the real game modules in
[Lune](https://lune-org.github.io) 0.11 with mocks for the Roblox services.
Run from the repository root:

```bash
lune run roblox/tests/smoke albert-park
```

Full flow: server and client start, the player walks into a garage, the
circuit builds, the autopilot drives two laps, laps are validated and saved,
the leaderboard updates, another player is relayed, pause menu, back to the
paddock and on to a second circuit. `APEX_MOBILE=1` runs the phone layout with
touch controls.

```bash
lune run roblox/tests/lapsim
```

Autopilot laps of all four circuits (track limits, wall hits, lap times).

```bash
lune run roblox/tests/imported_car
```

The imported-car path against fake Studio imports (axis conversions,
units, flattened hierarchies) and the fallback to the part-built car.

For visual checks, `lune run roblox/tests/dump circuit spa roblox/tests/.out/spa.json`
(or `car`, `hub`) dumps parts for `roblox/tests/preview.html`, and
`APEX_GUI_DUMP=1` with the smoke test dumps the GUIs for `roblox/tests/gui.html`.
Serve the repository with any static web server to open them.

**Not verified here:** the game has not been run inside Roblox Studio. Rendering
and frame rate on real devices, the 3D Importer's actual output, sounds and
live multiplayer networking still need a play test in Studio.

## The web prototype

`web/` is the first version of the game for the browser (three.js, Blender
glTF models). Serve the repository and open `web/circuits/<id>.html`. It has
no hub page and is not needed by the Roblox game; delete the folder if you
don't want it (`roblox/tests/preview.html` borrows three.js from it, and
`blender/` writes its glTF and track JSON there, which
`roblox/tools/export_tracks.py` reads to regenerate the Luau track modules).

## Credits

* Circuit centrelines and widths: [TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database),
  LGPL-3.0 (see `blender/data/LICENSE-racetrack-database.txt`).
* [three.js](https://threejs.org) (MIT) in `web/vendor`.

Apex GP is a fan project with a generic car; it is not affiliated with any
racing series, team or circuit.

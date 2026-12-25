# Crumble

A comic-book demolition sandbox for WebXR, built with Meta's Immersive Web SDK
(IWSDK 1.3). It is inspired by Aftershock on spawn.co, but the code, models and
sounds here are original.

**Play it: https://crumblevr.web.app** (Quest browser or desktop)

![A rocket hits the hotel, its lower floors fail, and it collapses](preview.jpg)

The rooftop signs nod to three of yellkell's other games: FIRE FIGHT 2, PEPPERBALL
LEAGUE and PAD WORK (`src/city/kit-nods.ts`). Shoot the FF2 one.

## Run it

```sh
npm install
npm run dev
```

- **Desktop:** the command opens a browser window. Choose *Enter VR* to use the
  emulated Quest 3, or add `?desktop` to the address to play with mouse and
  keyboard. On the published site, a computer with no headset gets *Play* instead
  of *Enter VR*.
- **Quest, same Wi-Fi:** run `npx iwsdk dev status` and open the first address
  under `runtimeUrls.network` in the Quest browser. Accept the warning about the
  local certificate, then choose *Enter VR*.
- **Quest, USB:** run `adb reverse tcp:8091 tcp:8091`, then open
  `https://localhost:8091` in the Quest browser.

`npm run deploy` builds the game and publishes it to https://crumblevr.web.app
(Firebase Hosting, needs `firebase login`). Every push to `main` also publishes a
copy to https://yellkell.github.io/crumble/ (`.github/workflows/pages.yml`).

## Controls

| Action        | Headset           | Desktop          |
| ------------- | ----------------- | ---------------- |
| Move          | Left stick        | WASD, Shift runs |
| Turn          | Right stick       | Mouse            |
| Fire          | Right trigger     | Click            |
| Grapple       | Hold left trigger | Right click or Q |
| Switch weapon | B                 | 1, 2             |
| Detonate      | Right grip        | E                |
| Jump          | A                 | Space            |
| Rebuild       | Hold X            | Hold R           |

**Swinging:** the grapple reaches 95 m and holds onto any building, including the
outer city, which never breaks. Hook near a roof edge to land on the roof. Hook
higher up a wall and off to one side to swing past it, and let go on the way up
to be thrown onwards.

**The ending:** when the fifth building falls, the world drops into slow motion,
TOTAL DEMOLITION! slams across the sky, and a results page opens once you stop
shooting. The clock runs from your first shot to the last building. Every second
under 5:00 adds 1,000 points, and every shot under 100 adds 2,000. The best score
and time are kept in the browser. On the page, hold the rebuild button to go
again, fire to keep smashing, or open yellkell.com by pointing at it and firing
(Y on desktop).

## How the destruction works

IWSDK's physics (Havok) allows one rigid body per entity, and a Quest cannot
simulate 1,500 loose pieces. So the work is split:

1. `src/city/structure.ts` works out how weight flows from slabs into columns and
   down to the ground. Losing a column loads its neighbours. Overloaded columns
   build up strain and fail, which is how a collapse spreads.
2. `src/systems/destruction.ts` hands only the parts that broke loose to Havok, as
   room-sized chunks first, then single pieces, then rubble.
3. Everything still standing is drawn with instancing, one draw call per piece type.

## How the comic look works

There are no textures or realistic lighting. One material in `src/city/comic.ts`
draws everything:

- **Shade is printed as dots.** The sun only decides where the dots go.
- **Ink lines and dots live on the surfaces, not the screen,** so both eyes see
  the same picture and nothing slides when you move your head. Their size follows
  distance, and they fade out before they get too small to draw cleanly.
- **Outlines** are a slightly larger dark shell behind each object.
- **No two visible surfaces share a plane.** That is what made the walls flicker
  in the first version. `tests/coplanar.mjs` lists any that do.

| To change                              | Look in                      |
| -------------------------------------- | ---------------------------- |
| Buildings, streets, props              | `src/city/city.ts`           |
| How strong a building is (`safety`)    | `src/city/city.ts`           |
| Piece list, room interiors             | `src/city/kit.ts`            |
| Façades; cars, trees, signs            | `src/city/kit-facades.ts`, `src/city/kit-props.ts` |
| Dots, ink, outlines                    | `src/city/comic.ts`          |
| Blast size, physics limits per device  | `src/systems/destruction.ts` |
| Walking, jumping, grapple, comfort     | `src/systems/player.ts`      |
| Weapon behaviour, wrist readout        | `src/systems/weapons.ts`     |
| Weapon models                          | `src/systems/arsenal.ts`     |
| The bazooka's eyes                     | `src/systems/eyes.ts`        |
| The ending, bonuses, saved bests       | `src/systems/finale.ts`      |
| Results page and sky lettering         | `src/fx/results.ts`          |
| BOOM! lettering                        | `src/fx/words.ts`            |
| Fire, smoke, dust, sound               | `src/fx/`                    |

## Tests

With the dev server started by
`npx iwsdk dev up --ai-mode agent --allow-browser-automation`, these drive the
game in the emulator (they need Bash and Python with Pillow):

```sh
bash tests/xr.sh                 # every headset control
bash tests/run.sh desktop.mjs    # every desktop control
bash tests/run.sh finale.mjs     # the ending on desktop
bash tests/finalexr.sh           # the ending in a headset
bash tests/run.sh title.mjs      # the title page on each kind of device
node tests/solo.mjs game https://crumblevr.web.app/   # play a published copy
bash tests/run.sh blast.mjs      # bring down the hotel
bash tests/run.sh others.mjs     # bring down the other four
bash tests/run.sh cost.mjs       # main-thread time per frame
bash tests/run.sh live.mjs       # play the published site
bash tests/run.sh tris.mjs       # triangles and draw calls
bash tests/run.sh coplanar.mjs   # surfaces that would flicker
bash tests/run.sh flicker.mjs && python tests/flicker.py   # flicker on screen (needs NumPy)
bash tests/grapple.sh 0 20.6 -26.6        # headset: grapple onto the hotel roof
bash tests/grapple.sh -29.8 27.6 42.7     # headset: grapple onto an outer tower
bash tests/run.sh swing.mjs      # swing through the outer city, simulated
bash tests/run.sh towers.mjs     # views of the outer city
bash tests/edges.sh              # comfort ring and charge gun, in a headset session
bash tests/run.sh arms.mjs       # both guns from several sides
bash tests/run.sh eyes.mjs       # the bazooka's eyes at rest and through a shot
bash tests/run.sh sockets.mjs    # do the eyes stay clear of their sockets?
bash tests/run.sh dial.mjs       # gap between the bazooka and its dial
bash tests/run.sh paint.mjs      # time to draw one frame on this computer
```

## Credits

Lettering is set in [Bangers](https://fonts.google.com/specimen/Bangers) by
Vernon Adams, used under the SIL Open Font License 1.1.
The title logo and app icon are drawn from the same font by `tools/logo.py`;
`tools/icons.mjs` renders the icon sizes in `public/icons`.
The tab icon is the bazooka's eye, drawn by hand for tiny sizes in
`public/icons/favicon.svg`.

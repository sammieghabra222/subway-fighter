# Subway Fighter

A first-person fighting game set on the New York City subway. Pick a line, get on at a random station, ride toward the terminal. Passengers start acting strange, fix on you, then attack.

## Play

Play it at https://subway-fighter.amplify.app (desktop). Every push to `main` is built and published there by AWS Amplify (`amplify.yml`).

To run it yourself: `npm install`, then `npm run dev` and open the address it prints. `npm run single` packs everything into `release/Subway Fighter.html`, which opens with a double-click in Chrome or Safari.

## Where things are

- `src/fleet.js`: which cars run on each line, seat colors and layout
- `src/car.js`: car interiors, except the newer numbered-line cars (2, 4, 5, 7), which are in `src/ntt.js`: `ntt-shell.js` (walls, ceiling, windows), `ntt-fit.js` (seats, poles, doors) and `ntt-prints.js` (strip maps, LED sign, ads, stickers). `src/world.js`: tunnels, elevated track, stations
- `src/prints.js`: the system map, posters, notices and wall screens in the cars, and the close-up view of the map (M). The map is drawn by `tools/assets/map.mjs`, with lettering fixes in `map-labels.json`
- `src/crowd.js`: how many people are aboard, where they stand and sit, boarding and leaving, platform crowds. `src/lod.js`: cheaper bodies and clothing colors. `src/ridership.js`: train loads by station and hour, and the New York clock
- `src/director.js`: passengers and attackers. Only the manic riders (`src/manic.js`) ever start a fight. Stages are muttering, erratic, fixated, approach, fight
- `src/manic.js`: the riders who rant at the world: their routines, moods, voices, belongings (`src/manic-props.js`) and how bystanders react. `src/rants.json` holds everything they say
- `src/parties.js`: people who ride together, visitors, their talk and how they react as a group; what they wear and hold is in `src/party-props.js`. `src/talk.json` holds every line with its translation (voices: `tools/assets/talk_say.py`)
- `src/fear.js`: how ordinary riders take fright, from looking away to getting down on the floor, and who runs for the doors (voices: `tools/assets/fear_say.py`)
- `src/visitors.js`: sellers, people asking for change, musicians and dancers, and what the G key does with them (`src/visitor-props.js`, lines in `src/visits.json`; made by `tools/assets/visitors.py`, `visitors.mjs` and `visitors_say.py`). `dir.visitors.spawn("candy")` brings one in
- `src/weapons.js`: the knives and the pistol, their damage, and how a hand holds them. `src/armed.js`: attackers who carry one. `dir.armed.arm(person, 'gun')` hands one over
- `src/player.js`: movement, punches, kicks, pole and bar swings
- `src/loadout.js`: the player's own weapon, picked under "Carrying" on the menu (nothing, knife or gun; `GAME.start(id, { carry: 'gun' })` in tests). X takes it out or puts it away, click slashes or fires, S or W + click stabs, R reloads. It works only on people who are attacking: `fairGame` decides who that is. The numbers are `MINE` in `src/weapons.js`
- `src/audio.js`: recorded and synthesised train sounds, and the announcement speakers
- `tools/assets/`: scripts that produced `public/assets` (they expect source files under `/tmp`)

## Sources

- Crowding: a hand-made estimate of entries per station and hour (`tools/assets/ridership.py`), not MTA ridership data
- What each station looks like: English Wikipedia articles and Wikimedia Commons photos, plus nycsubway.org and SubwayNut pages, listed per station in `tools/assets/stations/`. Colors are read off photos, so they are close, not exact. Platform art is drawn as an abstract mosaic in the real work's colors, not copied
- Stations, stop order and line colors: MTA static GTFS feed, fall 2026
- Subway map: an original drawing, laid out by hand from the station list above. Not an MTA map. Lettering in Inter (SIL Open Font License)
- People and body motion: Microsoft Rocketbox (MIT License, Copyright (c) 2020 Microsoft). The ranting riders are Rocketbox avatars with repainted textures and added clothing, hair and beards (`tools/assets/riders.py`, `riders.mjs`)
- Voices: generated with Kokoro TTS (Apache 2.0). They are not recordings of MTA announcers
- Train ride, departure, arrival, door and chime recordings (all Creative Commons 0, from freesound.org): "Inside NYC Subway Train 2" by georgisound (466175), "NYC Subway Train Approach Doors Announce Depart" by 8ahpu (238303), "NYC_Subway, ding dong door opening sound" by carroll27 (187314)
- Other train sounds, and all fight sounds: synthesised in the browser
- Car interiors: modeled by hand, checked against Wikimedia Commons photos. The newer numbered-line cars follow photos taken aboard in December 2026; their ads and artwork are our own

Not affiliated with the MTA.

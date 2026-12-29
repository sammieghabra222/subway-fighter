# Subway Fighter

A first-person fighting game set on the New York City subway. Pick a line, get on at a random station, ride toward the terminal. Passengers start acting strange, fix on you, then attack.

## Play

`npm install`, then `npm run dev` and open the address it prints. `npm run single` packs everything into `release/Subway Fighter.html`, which opens with a double-click in Chrome or Safari.

## Where things are

- `src/fleet.js`: which cars run on each line, seat colors and layout, and which stations are above ground (the above-ground list was written by hand)
- `src/car.js`: car interiors. `src/world.js`: tunnels, elevated track, stations
- `src/director.js`: passengers and attackers. Stages are muttering, erratic, fixated, approach, fight
- `src/player.js`: movement, punches, kicks, pole and bar swings
- `src/audio.js`: synthesised train sounds and the announcement speakers
- `tools/assets/`: scripts that produced `public/assets` (they expect source files under `/tmp`)

## Sources

- Stations, stop order and line colors: MTA static GTFS feed, fall 2026
- People and body motion: Microsoft Rocketbox (MIT License, Copyright (c) 2020 Microsoft)
- Voices: generated with Kokoro TTS (Apache 2.0). They are not recordings of MTA announcers
- Train, door and fight sounds: synthesised in the browser

Not affiliated with the MTA.

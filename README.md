# Metal top ten 2026

A community ballot: members pick and rank ten metal albums from 2026, then see combined and per-genre rankings.

- `docs/`: the site, served by GitHub Pages
- `build/albums.txt`: the catalogue (artist, album, country, subgenres). `build/build.py <folder of saved list pages>` checks each entry against the lists and writes `docs/albums.js`
- `build/schema.sql`: database tables and functions (Supabase). Tables are private; the page can only call the `aoty_*` functions

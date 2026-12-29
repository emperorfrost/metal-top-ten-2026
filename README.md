# Metal top ten 2026

A community ballot: members pick and rank ten metal albums from 2026, then see combined and per-genre rankings.

- `docs/`: the site, served by GitHub Pages
- `build/albums.txt`: the catalogue (artist, album, country, subgenres). `build/build.py <folder of saved list pages>` checks each entry against the lists and writes `docs/albums.js`
- `build/schema.sql`: database tables and functions (Supabase). Tables are private; the page can only call the `aoty_*` functions

## Write-ins

After a ballot is sent, the page calls the Supabase function `supabase/functions/aoty-verify`. It looks each write-in up on MusicBrainz and Deezer. A real 2026 metal release joins the catalogue for everyone, under its correct spelling; anything else stays on that member's ballot but never counts. The tables and rules are in `build/schema-2-lookups.sql`; `build/schema-3-mine.sql` adds the member's own picks to the results for the strip on the Rankings page. The function reads the published `albums.js`, so catalogue changes reach the rankings after they are live.

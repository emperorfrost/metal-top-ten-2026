// Is a write-in a real 2026 metal release, and what style is it? MusicBrainz first (tags), then Deezer.
// "error" means a service didn't answer, so the write-in is retried later rather than rejected.
type Pick = { artist: string; album: string; tags: string[] };
type Album = { a: string; b: string; t: string[]; c: string };
export type Verdict = { status: "found" | "not_found" | "not_2026" | "not_metal" | "error"; detail: string; album?: Album };

const YEAR = "2026";
const STYLE: Record<string, string> = {
  "heavy metal": "trad", "traditional heavy metal": "trad", "nwobhm": "trad", "new wave of traditional heavy metal": "trad", "speed metal": "speed", "epic heavy metal": "epic", "occult rock": "occult",
  "power metal": "power", "symphonic power metal": "power", "symphonic metal": "symph", "thrash metal": "thrash", "blackened thrash metal": "bthrash", "black thrash": "bthrash", "technical thrash metal": "tthrash", "crossover thrash": "crossover", "groove metal": "groove",
  "death metal": "death", "old school death metal": "death", "melodic death metal": "melo", "technical death metal": "tech", "progressive death metal": "pdeath", "brutal death metal": "brutal", "slam death metal": "brutal", "dissonant death metal": "diss", "blackened death metal": "bdeath", "war metal": "bdeath",
  "black metal": "black", "atmospheric black metal": "atmo", "melodic black metal": "mblack", "symphonic black metal": "sblack", "post-black metal": "post", "blackgaze": "post", "avant-garde black metal": "avblack", "dissonant black metal": "avblack", "viking metal": "viking",
  "doom metal": "doom", "traditional doom metal": "doom", "epic doom metal": "doom", "death doom": "ddoom", "death-doom": "ddoom", "death doom metal": "ddoom", "death-doom metal": "ddoom", "gothic doom metal": "gdoom", "funeral doom": "funeral", "funeral doom metal": "funeral", "stoner metal": "stoner", "stoner doom": "stoner", "drone metal": "drone",
  "sludge metal": "sludge", "atmospheric sludge metal": "postm", "post-metal": "postm", "southern metal": "south", "progressive metal": "prog", "djent": "djent", "avant-garde metal": "avant", "experimental metal": "avant",
  "metalcore": "mcore", "melodic metalcore": "melcore", "progressive metalcore": "pcore", "mathcore": "math", "deathcore": "dcore", "metallic hardcore": "hc", "beatdown hardcore": "hc", "grindcore": "grind", "deathgrind": "grind", "goregrind": "grind", "crust punk": "crust", "d-beat": "crust", "powerviolence": "pv",
  "industrial metal": "ind", "alternative metal": "alt", "nu metal": "nu", "electronicore": "ecore", "gothic metal": "goth", "folk metal": "folk", "pagan metal": "folk",
};
const METAL = /metal|deathcore|metalcore|mathcore|grind|djent|sludge|\bdoom\b/i;

export const fold = (s: string) => s.toLowerCase().replace(/ø/g, "o").replace(/ł/g, "l").replace(/ð/g, "d").replace(/æ/g, "ae").replace(/&/g, "and").normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
const numerals = (s: string) => (s.toLowerCase().match(/\b(\d+|[ivx]+)\b/g) || []).join();
function distance(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// Same name allowing small typos. Short names must match exactly, and so must "Part II" / "Vol. 3".
export function alike(p: string, q: string) {
  const a = fold(p), b = fold(q);
  if (!a || !b) return false;
  if (a === b) return true;
  const n = Math.max(a.length, b.length);
  return n >= 5 && numerals(p) === numerals(q) && distance(a, b) / n <= .2;
}
const stripEdition = (s: string) => s.replace(/\s*[([](deluxe|expanded|bonus|limited|special)[^)\]]*[)\]]\s*$/i, "");

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function json(url: string, tries = 3): Promise<any> {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "MetalTopTen/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      if (r.ok && !j.error) return j;
    } catch { /* busy or slow: try again */ }
    await wait(1200 * (i + 1));
  }
  throw new Error("no answer from " + new URL(url).host);
}
let lastMB = 0;
async function musicbrainz(path: string, params: Record<string, string>) { // one request a second, as they ask
  await wait(Math.max(0, lastMB + 1100 - Date.now()));
  try { return await json(`https://musicbrainz.org/ws/2/${path}?${new URLSearchParams({ ...params, fmt: "json" })}`, 2); } finally { lastMB = Date.now(); }
}
export function styles(tags: { name: string; count: number }[], chosen: string[]) {
  const score: Record<string, number> = {};
  for (const t of tags) {
    const id = STYLE[t.name.toLowerCase()];
    if (id && t.count > 0) score[id] = Math.max(score[id] || 0, t.count * (id === "trad" ? .5 : 1));
  }
  const ids = Object.keys(score).sort((p, q) => score[q] - score[p]);
  const specific = ids.filter((x) => x !== "trad");
  if (!specific.length) return chosen.length ? chosen.slice(0, 1) : ids;
  const agreed = chosen.filter((x) => ids.includes(x));
  return [...new Set([...agreed, ...ids])].slice(0, 3);
}

const phrase = (s: string) => `"${s.replace(/["\\]/g, " ").trim()}"`;
const nation = (c?: string) => c === "GB" ? "UK" : c || "";

// Exact names only: MusicBrainz is slow with fuzzy searches, so Deezer handles the typos.
async function inMusicBrainz(artist: string, album: string) {
  const r = await musicbrainz("release-group", { query: `artist:${phrase(artist)} AND releasegroup:${phrase(album)}`, limit: "15" });
  const by = (g: any) => g["artist-credit"]?.find((c: any) => alike(c.name, artist) || alike(c.artist.name, artist));
  const same = (r["release-groups"] || []).filter((g: any) => ["Album", "EP"].includes(g["primary-type"]) && !(g["secondary-types"] || []).some((s: string) => /live|compilation|remix|demo/i.test(s)) && by(g) && alike(stripEdition(g.title), album));
  const g = same.find((g: any) => g["first-release-date"]?.startsWith(YEAR));
  if (!g) return { other: same[0]?.["first-release-date"]?.slice(0, 4) || "" };
  const who = by(g).artist, a = await musicbrainz("artist/" + who.id, { inc: "tags" });
  const tags = [...(g.tags || []), ...(a.tags || [])].filter((t: any) => t.count > 0);
  return { a: g["artist-credit"].map((c: any) => c.name + (c.joinphrase || "")).join(""), b: g.title, tags, c: nation(a.country), metal: METAL.test(`${who.disambiguation || ""} ${tags.map((t: any) => t.name).join(" ")}`) };
}

export async function check(p: Pick): Promise<Verdict> {
  if (!fold(p.artist) || !fold(p.album)) return { status: "not_found", detail: "no usable words" };
  let failed = "", other = "", seen = "", noBackup = false;
  const found = (m: any, detail: string): Verdict => ({ status: "found", detail, album: { a: m.a, b: m.b, t: styles(m.tags || [], p.tags), c: m.c || "" } });
  try {
    const m = await inMusicBrainz(p.artist, p.album);
    if (m.metal) return found(m, "MusicBrainz");
    if (m.a) seen = `${m.a} - ${m.b}`;
    other = m.other || "";
  } catch (e) { failed = String((e as Error).message); }
  try {
    const r = await json(`https://api.deezer.com/search/album?${new URLSearchParams({ q: `${p.artist} ${p.album}`, limit: "10" })}`);
    for (const d of (r.data || []).filter((d: any) => d.record_type !== "single" && alike(d.artist.name, p.artist) && alike(stripEdition(d.title), p.album)).slice(0, 4)) {
      const full = await json(`https://api.deezer.com/album/${d.id}`);
      if (!full.release_date?.startsWith(YEAR)) { other ||= full.release_date?.slice(0, 4) || ""; continue; }
      const real = { a: d.artist.name, b: stripEdition(d.title) };
      const corrected = fold(real.a) !== fold(p.artist) || fold(real.b) !== fold(p.album);
      const m = corrected ? await inMusicBrainz(real.a, real.b).catch(() => null) : null;
      if (m?.metal) return found(m, "Deezer, MusicBrainz");
      // Deezer dates reissues by their reissue, so an older original on MusicBrainz wins.
      if (m?.other || (other && !corrected)) { other = m?.other || other; continue; }
      // Deezer files some metal under Rock, so the band's other releases count as evidence too (464 is its metal genre).
      const metal = METAL.test((full.genres?.data || []).map((g: any) => g.name).join(" ")) || (await json(`https://api.deezer.com/artist/${d.artist.id}/albums?limit=50`)).data?.some((x: any) => x.genre_id === 464);
      if (metal) return found(real, "Deezer");
      seen ||= `${real.a} - ${real.b}`;
    }
  } catch (e) { failed ||= String((e as Error).message); noBackup = true; }
  // MusicBrainz often turns servers away. If Deezer answered and knows nothing, call it not found; those are retried daily.
  if (failed && (noBackup || seen)) return { status: "error", detail: failed };
  if (seen) return { status: "not_metal", detail: seen };
  if (other) return { status: "not_2026", detail: other };
  return { status: "not_found", detail: "" };
}

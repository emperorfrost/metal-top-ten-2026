"use strict";
{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = s => s.toLowerCase().replace(/ø/g, "o").replace(/ł/g, "l").replace(/ð/g, "d").replace(/æ/g, "ae").replace(/&/g, "and").normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* ---------- genres ---------- */
const FAMILIES = [
  ["heavy", "Heavy & power", { trad: "Traditional heavy metal", speed: "Speed metal", epic: "Epic metal", occult: "Occult metal", power: "Power metal", symph: "Symphonic metal" }],
  ["thrashf", "Thrash", { thrash: "Thrash metal", bthrash: "Blackened thrash", tthrash: "Technical thrash", crossover: "Crossover", groove: "Groove metal" }],
  ["deathf", "Death metal", { death: "Death metal", melo: "Melodic death", tech: "Technical death", pdeath: "Progressive death", brutal: "Brutal death", diss: "Dissonant death", bdeath: "Blackened death" }],
  ["blackf", "Black metal", { black: "Black metal", atmo: "Atmospheric black", mblack: "Melodic black", sblack: "Symphonic black", post: "Post-black & blackgaze", avblack: "Avant-garde black", viking: "Viking metal" }],
  ["doomf", "Doom", { doom: "Doom metal", ddoom: "Death-doom", gdoom: "Gothic doom", funeral: "Funeral doom", stoner: "Stoner metal", drone: "Drone metal" }],
  ["sludgef", "Sludge & post", { sludge: "Sludge metal", postm: "Post-metal", south: "Southern metal", noise: "Noise metal" }],
  ["progf", "Progressive", { prog: "Progressive metal", pdeath: "Progressive death", djent: "Djent", avant: "Avant-garde metal" }],
  ["coref", "Metalcore & deathcore", { mcore: "Metalcore", melcore: "Melodic metalcore", pcore: "Progressive metalcore", math: "Mathcore", dcore: "Deathcore" }],
  ["hardf", "Hardcore & grind", { hc: "Metallic hardcore", grind: "Grindcore", crust: "Crust & D-beat", pv: "Powerviolence" }],
  ["indf", "Industrial & nu", { ind: "Industrial metal", alt: "Alternative metal", nu: "Nu metal", ecore: "Electronicore" }],
  ["gothf", "Gothic & folk", { goth: "Gothic metal", folk: "Folk metal" }],
].map(([id, name, subs]) => ({ id, name, subs }));
const SUB = Object.assign({}, ...FAMILIES.map(f => f.subs));
const family = id => FAMILIES.find(f => f.id === id);
const familyOf = sub => FAMILIES.find(f => sub in f.subs);
const inFamily = (x, f) => x.t.some(t => t in f.subs);

const keyOf = (a, b) => norm(a) + "|" + norm(b);
const CAT = new Map(), ARTISTS = new Map(), freq = {};
function register(x) {
  CAT.set(keyOf(x.a, x.b), x);
  const e = ARTISTS.get(x.a) || { a: x.a, t: [], c: x.c, n: 0, first: x.t[0] };
  for (const t of x.t) if (!e.t.includes(t)) { e.t.push(t); freq[t] = (freq[t] || 0) + 1; }
  e.n = Math.max(e.n, x.s.length); ARTISTS.set(x.a, e);
}
ALBUMS.forEach(register);
/* Related = shared subgenres, rarer ones counting for more; same main style and same country nudge it up. */
function related(name) {
  const me = ARTISTS.get(name), out = [];
  for (const o of ARTISTS.values()) {
    if (o.a === name) continue;
    const shared = me.t.filter(t => o.t.includes(t));
    if (!shared.length) continue;
    out.push({ ...o, shared, w: shared.reduce((s, t) => s + 1 / Math.log(2 + freq[t]), 0) + (o.first === me.first ? .2 : 0) + (o.c && o.c === me.c ? .1 : 0) + o.n * .008 });
  }
  return out.sort((p, q) => q.w - p.w);
}

/* ---------- sigils: a symmetrical thorned mark grown from the name ---------- */
const sigCache = {};
function sigil(name) {
  if (sigCache[name]) return sigCache[name];
  let h = 2166136261;
  for (const c of name) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  const rnd = () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  const n = 5 + Math.floor(rnd() * 4), tips = [];
  for (let i = 0; i <= n; i++) tips.push({ ang: Math.PI * (i / n) + (i && i < n ? (rnd() - .5) * .22 : 0), r: i % 2 ? 24 + rnd() * 14 : 36 + rnd() * 14 });
  const pt = (ang, r) => `${(Math.sin(ang) * r).toFixed(1)} ${(-Math.cos(ang) * r).toFixed(1)}`;
  const ring = [...tips, ...tips.slice(1, -1).reverse().map(t => ({ ang: 2 * Math.PI - t.ang, r: t.r }))];
  const waist = 9 + rnd() * 7;
  let d = "M" + pt(ring[0].ang, ring[0].r);
  ring.forEach((t, i) => {
    const u = ring[(i + 1) % ring.length], end = i === ring.length - 1 ? 2 * Math.PI : u.ang;
    d += `Q${pt((t.ang + end) / 2, waist)} ${pt(end, u.r)}`;
  });
  return sigCache[name] = `<svg viewBox="-50 -50 100 100" aria-hidden="true"><path d="${d}Z"/></svg>`;
}

/* ---------- state ---------- */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("aoty26-" + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("aoty26-" + k, JSON.stringify(v)); } catch { /* private mode: the ballot lives for this visit */ } }
};
let picks = store.get("picks", []), token = store.get("token", null), voted = store.get("voted", false), dirty = store.get("dirty", false);
let focus = { type: "root" }, shown = 40, open = true;
const has = x => picks.findIndex(p => keyOf(p.a, p.b) === keyOf(x.a, x.b));

async function rpc(fn, args = {}) {
  if (!CONFIG.url) throw new Error("offline");
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(`${CONFIG.url}/rest/v1/rpc/${fn}`, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", apikey: CONFIG.key }, body: JSON.stringify(args) });
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.message || "http_" + r.status);
    return j;
  } finally { clearTimeout(timer); }
}

/* ---------- map ---------- */
const same = (p, q) => p.type === q.type && p.id === q.id;
function go(f, scroll) {
  focus = f; shown = 40; $("search").value = "";
  drawMap(); drawList();
  if (scroll) $("map").scrollIntoView({ behavior: "smooth", block: "start" });
}
function mapData() {
  const cap = $("map").clientWidth < 600 ? 8 : 12;
  if (focus.type === "root") return { hub: { name: "2026", sub: plural(ALBUMS.length, "album") }, hint: "Choose a style to open it up",
    nodes: FAMILIES.map(f => ({ to: { type: "family", id: f.id }, name: f.name, sub: ALBUMS.filter(x => inFamily(x, f)).length })) };
  if (focus.type === "family") {
    const f = family(focus.id);
    return { hub: { name: f.name, sub: plural(ALBUMS.filter(x => inFamily(x, f)).length, "album") }, hint: "Choose a subgenre to meet its artists",
      nodes: Object.entries(f.subs).map(([id, name]) => ({ to: { type: "sub", id, fam: f.id }, name, sub: ALBUMS.filter(x => x.t.includes(id)).length })) };
  }
  const artistNode = e => ({ to: { type: "artist", id: e.a, from: focus.type === "sub" ? focus : focus.from }, name: e.a, sub: "", w: e.w, picked: picks.some(p => p.a === e.a) });
  if (focus.type === "sub") {
    const all = [...ARTISTS.values()].filter(e => e.t.includes(focus.id)).sort((p, q) => q.n - p.n);
    return { hub: { name: SUB[focus.id], sub: plural(all.length, "artist") }, nodes: all.slice(0, cap).map(artistNode),
      hint: all.length > cap ? `Top ${cap} by acclaim. All ${all.length} are listed below.` : "Choose an artist to see who sits close to them" };
  }
  const e = ARTISTS.get(focus.id);
  return { hub: { name: e.a, sub: e.t.map(t => SUB[t]).slice(0, 2).join(", ") }, nodes: related(e.a).slice(0, cap).map(artistNode), hint: "Closest in style. Thicker lines share more." };
}
const live = new Map();
function drawMap() {
  const box = $("map"), W = box.clientWidth, H = box.clientHeight;
  if (!W) return;
  const { hub, nodes, hint } = mapData(), small = W < 600;
  const cx = W / 2, cy = H / 2 - 2, rx = Math.min(W / 2 - (small ? 46 : 70), 430), ry = H / 2 - 92;
  const want = new Map(), lines = [];
  want.set("hub:" + hub.name, { ...hub, hub: true, x: cx, y: cy });
  nodes.forEach((n, i) => {
    const ang = -Math.PI / 2 + 2 * Math.PI * i / nodes.length, k = nodes.length > 7 && i % 2 ? (small ? .9 : .8) : 1;
    const x = cx + Math.cos(ang) * rx * k, y = cy + Math.sin(ang) * ry * k;
    want.set(n.to.type + ":" + n.to.id, { ...n, x, y });
    lines.push(`<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke-width="${n.w ? Math.min(7, 1 + n.w * 3.5).toFixed(1) : 2}"/>`);
  });
  $("lines").innerHTML = lines.join("");
  for (const [k, el] of live) if (!want.has(k)) {
    el.style.opacity = 0; el.style.pointerEvents = "none"; el.tabIndex = -1; el.setAttribute("aria-hidden", "true");
    live.delete(k); setTimeout(() => el.remove(), 360);
  }
  for (const [k, n] of want) {
    let el = live.get(k);
    if (!el) {
      el = document.createElement("button");
      el.type = "button";
      el.innerHTML = `${sigil(n.name)}<b>${esc(n.name)}</b><small></small>`;
      el.style.transform = `translate(${cx}px,${cy}px) scale(.2)`; el.style.opacity = 0;
      $("nodes").append(el); live.set(k, el); el.getBoundingClientRect();
    }
    el.className = n.hub ? "hub" : n.picked ? "picked" : "";
    if (n.hub) { el.disabled = true; } else el.onclick = () => go(n.to);
    el.querySelector("small").textContent = n.sub ?? "";
    el.style.opacity = 1; el.style.transform = `translate(${n.x}px,${n.y}px)`;
  }
  $("hint").textContent = hint;
  const trail = [{ name: "All metal", to: { type: "root" } }], s = focus.type === "sub" ? focus : focus.from;
  if (focus.type === "family") trail.push({ name: family(focus.id).name, to: focus });
  if (s) trail.push({ name: family(s.fam).name, to: { type: "family", id: s.fam } }, { name: SUB[s.id], to: s });
  if (focus.type === "artist") trail.push({ name: focus.id, to: focus });
  $("crumbs").replaceChildren(...trail.map((t, i) => {
    const b = document.createElement("button"); b.textContent = t.name;
    if (i === trail.length - 1) b.setAttribute("aria-current", "true"); else b.onclick = () => go(t.to);
    return b;
  }));
  $("crumbs").hidden = trail.length < 2;
}

/* ---------- list ---------- */
function currentList() {
  const q = norm($("search").value);
  if (q) return { title: "Search results", rows: ALBUMS.filter(x => norm(x.a + x.b + x.t.map(t => SUB[t]).join("")).includes(q)) };
  if (focus.type === "family") { const f = family(focus.id); return { title: f.name, rows: ALBUMS.filter(x => inFamily(x, f)) }; }
  if (focus.type === "sub") return { title: SUB[focus.id], rows: ALBUMS.filter(x => x.t.includes(focus.id)) };
  if (focus.type === "artist") {
    const near = related(focus.id).slice(0, 20).map(e => e.a), at = a => a === focus.id ? -1 : near.indexOf(a);
    return { title: `${focus.id} and related`, keep: true, rows: ALBUMS.filter(x => x.a === focus.id || near.includes(x.a)).sort((p, q) => at(p.a) - at(q.a)) };
  }
  return { title: "All albums", rows: ALBUMS };
}
function drawList() {
  let { title, rows, keep } = currentList();
  if ($("sort").value === "az") rows = [...rows].sort((p, q) => p.a.localeCompare(q.a)); else if (!keep) rows = [...rows].sort((p, q) => q.s.length - p.s.length);
  $("list-title").textContent = `${title} (${rows.length})`;
  $("albums").innerHTML = rows.slice(0, shown).map(x => {
    const i = ALBUMS.indexOf(x), r = has(x), q = encodeURIComponent(`${x.a} ${x.b}`);
    return `<li><button class="sig" data-artist="${i}" aria-label="Artists related to ${esc(x.a)}">${sigil(x.a)}</button>
      <div><button class="who" data-artist="${i}">${esc(x.a)}</button><span class="alb">${esc(x.b)}</span>
      <div class="meta">${x.t.map(t => `<button data-sub="${t}">${SUB[t]}</button>`).join("")}${x.s.length ? `<span title="${esc(x.s.join(", "))}">${plural(x.s.length, "year-end list")}</span>` : "<span>Added by the community</span>"}<a href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">Listen</a></div></div>
      <button class="add${r >= 0 ? " in" : ""}" data-add="${i}" aria-label="${r >= 0 ? "Remove" : "Add"} ${esc(x.a)}, ${esc(x.b)}">${r >= 0 ? "No. " + (r + 1) : "Add"}</button></li>`;
  }).join("") || `<li><span></span><span>Nothing matches. If it came out in 2026, write it in below.</span></li>`;
  $("more").hidden = rows.length <= shown; $("more").textContent = `Show more (${rows.length - shown} left)`;
}
$("albums").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.add) { const x = ALBUMS[b.dataset.add], r = has(x); r >= 0 ? removePick(r) : addPick({ a: x.a, b: x.b, t: x.t }); }
  else if (b.dataset.sub) { const id = b.dataset.sub, f = focus.type === "family" && id in family(focus.id).subs ? family(focus.id) : familyOf(id); go({ type: "sub", id, fam: f.id }, true); }
  else if (b.dataset.artist) go({ type: "artist", id: ALBUMS[b.dataset.artist].a, from: focus.type === "sub" ? focus : focus.from }, true);
});
$("search").oninput = () => { shown = 40; drawList(); };
$("sort").onchange = drawList;
$("more").onclick = () => { shown += 40; drawList(); };

/* ---------- ballot ---------- */
let toastTimer;
function toast(msg, undo) {
  const t = $("toast"), b = t.querySelector("button");
  t.querySelector("span").textContent = msg; b.hidden = !undo; b.onclick = () => { undo(); t.classList.remove("on"); };
  t.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 4500);
}
function changed() { dirty = true; store.set("dirty", true); store.set("picks", picks); drawBallot(); drawList(); drawMap(); }
function addPick(p) {
  if (picks.length >= 10) { toast("Your ten are full. Remove one to make room."); return false; }
  picks.push(p); changed(); toast(`${p.a} is your no. ${picks.length}`); return true;
}
function removePick(i) { const [p] = picks.splice(i, 1); changed(); toast(`Removed ${p.a}`, () => { if (picks.length < 10 && has(p) < 0) { picks.splice(i, 0, p); changed(); } }); }
function move(i, j) { if (j < 0 || j >= picks.length || i === j) return; picks.splice(j, 0, picks.splice(i, 1)[0]); changed(); }
const icon = d => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
function drawBallot() {
  $("slots").innerHTML = Array.from({ length: 10 }, (_, i) => {
    const p = picks[i];
    return p ? `<li class="full" draggable="true" data-i="${i}"><i>${i + 1}</i><div><b>${esc(p.a)}</b><span>${esc(p.b)}</span></div><div class="ctl"><button data-m="up" ${i ? "" : "disabled"} aria-label="Move ${esc(p.a)} up">${icon("M3 10l5-5 5 5")}</button><button data-m="down" ${i < picks.length - 1 ? "" : "disabled"} aria-label="Move ${esc(p.a)} down">${icon("M3 6l5 5 5-5")}</button><button data-m="x" aria-label="Remove ${esc(p.a)}">${icon("M4 4l8 8M12 4l-8 8")}</button></div></li>`
      : `<li><i>${i + 1}</i><span class="empty">${i === picks.length ? "Add your next album" : ""}</span></li>`;
  }).join("");
  const s = $("submit");
  s.disabled = !picks.length || !open || (voted && !dirty);
  s.textContent = !open ? "Voting has closed" : voted ? (dirty ? "Save changes" : "Ballot is in") : picks.length === 10 ? "Submit your ten" : picks.length ? `Submit ${plural(picks.length, "album")}` : "Pick at least one album";
  $("edit-box").hidden = !voted;
  const up = $("ballot").classList.contains("open");
  $("sheet-toggle").innerHTML = `<span>Your ten: ${picks.length} of 10</span><span>${up ? "Close" : "Rank and submit"}</span>`;
}
$("slots").addEventListener("click", e => {
  const b = e.target.closest("[data-m]"); if (!b) return;
  const i = +b.closest("li").dataset.i, m = b.dataset.m;
  if (m === "x") return removePick(i);
  const j = m === "up" ? i - 1 : i + 1; move(i, j);
  const row = $("slots").children[j], again = row.querySelector(`[data-m=${m}]`); (again.disabled ? row.querySelector("[data-m]:not(:disabled)") : again)?.focus();
});
let dragging = null;
$("slots").addEventListener("dragstart", e => { dragging = +e.target.closest("li").dataset.i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", ""); });
$("slots").addEventListener("dragover", e => { if (dragging === null) return; e.preventDefault(); const li = e.target.closest("li"); for (const x of $("slots").children) x.classList.toggle("over", x === li); });
$("slots").addEventListener("drop", e => { e.preventDefault(); const li = e.target.closest("li"); if (li && dragging !== null) move(dragging, Math.min([...$("slots").children].indexOf(li), picks.length - 1)); });
$("slots").addEventListener("dragend", () => { dragging = null; for (const x of $("slots").children) x.classList.remove("over"); });
$("sheet-toggle").onclick = () => { const on = $("ballot").classList.toggle("open"); $("sheet-toggle").setAttribute("aria-expanded", on); drawBallot(); };

const MSG = { name_taken: "Someone has already voted under that name. If it was you, use your private edit link. Otherwise pick another name.", closed: "Voting has closed.", bad_name: "Enter a name of 2 to 40 characters.", duplicate_pick: "The same album is in your list twice. Remove one of them.", offline: "Voting isn't connected yet. Your picks are saved in this browser." };
const say = e => MSG[e.message] || "That didn't go through. Your picks are saved in this browser, so try again in a moment.";
$("name").value = store.get("name", "");
$("name").oninput = () => { store.set("name", $("name").value); if (voted) { dirty = true; store.set("dirty", true); drawBallot(); } };
$("submit-form").onsubmit = async e => {
  e.preventDefault(); $("form-msg").textContent = "";
  if (!token) { token = crypto.randomUUID(); store.set("token", token); }
  $("submit").disabled = true; $("submit").textContent = "Sending";
  try {
    await rpc("aoty_submit", { p_token: token, p_name: $("name").value, p_picks: picks });
    const first = !voted; voted = true; dirty = false; store.set("voted", true); store.set("dirty", false);
    $("ballot").classList.remove("open"); $("sheet-toggle").setAttribute("aria-expanded", "false");
    drawBallot(); status(); verifyWriteIns(); toast(first ? "Your ballot is in" : "Changes saved"); location.hash = "rankings"; if (view() === "rankings") loadResults();
  } catch (err) { drawBallot(); $("form-msg").textContent = say(err); }
};
async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("Your browser blocked copying"); } }
$("copy-edit").onclick = () => copy(`${location.origin}${location.pathname}#edit-${token}`, "Private link copied");

/* ---------- write-ins ---------- */
/* Verified write-ins join the catalogue for everyone. */
async function loadExtra() {
  let added = 0;
  for (const x of await rpc("aoty_extra").catch(() => [])) {
    const t = (x.t || []).filter(id => id in SUB);
    if (!t.length || CAT.has(keyOf(x.a, x.b))) continue;
    const album = { a: x.a, b: x.b, c: x.c, t, s: [] };
    ALBUMS.push(album); register(album); added++;
  }
  if (added) { drawList(); drawMap(); }
}
/* Ask the server to look up any write-ins that haven't been checked yet. */
async function verifyWriteIns() {
  if (picks.every(p => CAT.has(keyOf(p.a, p.b)))) return;
  try {
    for (let i = 0, left = 1; i < 4 && left; i++) {
      const r = await fetch(`${CONFIG.url}/functions/v1/aoty-verify`, { method: "POST", headers: { apikey: CONFIG.key, authorization: `Bearer ${CONFIG.key}` } });
      if (!r.ok) return;
      left = (await r.json()).left;
      await loadExtra();
      if (view() === "rankings") await loadResults();
    }
  } catch { /* the next ballot sent picks up whatever is left */ }
}
$("w-genre").innerHTML = `<option value="">Choose a style</option>` + FAMILIES.map(f => `<optgroup label="${esc(f.name)}">${Object.entries(f.subs).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</optgroup>`).join("");
$("open-write").onclick = () => { $("w-msg").textContent = ""; if (!$("w-artist").value) $("w-artist").value = $("search").value; $("write").showModal(); };
$("w-cancel").onclick = () => $("write").close();
$("write-form").onsubmit = e => {
  e.preventDefault();
  const a = $("w-artist").value.trim(), b = $("w-album").value.trim(), hit = CAT.get(keyOf(a, b));
  if (!a || !b) return;
  const p = hit ? { a: hit.a, b: hit.b, t: hit.t } : { a, b, t: [$("w-genre").value] };
  if (has(p) >= 0) { $("w-msg").textContent = "That album is already in your ten."; return; }
  $("write").close(); if (addPick(p)) e.target.reset();
};

/* ---------- rankings ---------- */
let results = null, rf = { fam: null, sub: null }, rankAll = false;
async function loadResults() {
  $("locked").hidden = voted; $("results").hidden = !voted;
  if (!voted) return;
  if (!results) $("rank-title").textContent = "Counting the ballots";
  try {
    const r = await rpc("aoty_results", { p_token: token });
    r.rows = r.rows.map(x => { const c = CAT.get(keyOf(x.a, x.b)); return c ? { ...x, t: c.t } : { ...x, t: x.t.filter(t => t in SUB) }; });
    results = r; drawResults();
  } catch (e) {
    if (e.message === "vote_first") { voted = false; store.set("voted", false); drawBallot(); $("locked").hidden = false; $("results").hidden = true; }
    else if (!results) $("rank-title").textContent = "The rankings didn't load. Reload to try again.";
  }
}
function rankRows() { return results.rows.filter(x => rf.sub ? x.t.includes(rf.sub) : rf.fam ? inFamily(x, family(rf.fam)) : true); }
const WHY = { checking: "being looked up", error: "waiting to be looked up again", not_found: "not found in the music databases", not_2026: "not a 2026 release", not_metal: "not listed as metal" };
const rankName = () => rf.sub ? SUB[rf.sub] : rf.fam ? family(rf.fam).name : "Community";
function places(rows) { let at = 0; return rows.map((x, i) => { const p = rows[i - 1]; if (!p || p.points !== x.points || p.votes !== x.votes || p.firsts !== x.firsts) at = i + 1; return at; }); }
function drawResults() {
  const rows = ranked = rankRows(); pl = places(rows);
  $("rank-genres").innerHTML = `<button data-f="" aria-pressed="${!rf.fam}">All metal</button>` + FAMILIES.map(f => `<button data-f="${f.id}" aria-pressed="${rf.fam === f.id}">${esc(f.name)}</button>`).join("");
  $("rank-sub").hidden = !rf.fam;
  if (rf.fam) { $("rank-sub").innerHTML = `<option value="">All subgenres</option>` + Object.entries(family(rf.fam).subs).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join(""); $("rank-sub").value = rf.sub || ""; }
  drawRanking(); drawStrip();
  $("rank-note").textContent = `From ${plural(results.ballots, "ballot")}. A first place earns 10 points, a tenth place 1. Ties go to the album on more ballots, then to the one with more first places. Genre lists include every album tagged with that style, so crossover albums can appear in several.${results.rows.some(x => x.mine) ? " In the strip, bar heights are compressed so low-scoring albums stay visible; the bars in the list are to scale." : ""}`;
  const un = results.unlisted || [];
  $("unlisted").hidden = !un.length;
  $("unlisted").innerHTML = un.length ? `<b>Your write-ins that don't count${un.some(x => x.s === "checking" || x.s === "error") ? " yet" : ""}</b>` + un.map(x => `<span>${esc(x.a)}, ${esc(x.b)}: ${WHY[x.s] || WHY.checking}</span>`).join("") : "";
}
function drawRanking() {
  const rows = ranked, max = rows[0]?.points || 1;
  const row = (x, i) => `<li data-i="${i}" class="${i ? "" : "top"}${x.mine ? " mine" : ""}"><i>${pl[i]}</i><div><span class="who">${esc(x.a)}</span><span class="alb">${esc(x.b)}</span><div class="meta">${x.mine ? `<span class="yours">Your no. ${x.mine}</span>` : ""}<span>${plural(x.votes, "ballot")}</span>${x.firsts ? `<span>${plural(x.firsts, "first place")}</span>` : ""}</div></div><div class="pts"><b>${x.points}</b>points</div><div class="track"><div style="width:${x.points / max * 100}%"></div></div></li>`;
  const only = around && rows.some(x => x.mine);
  $("rank-title").textContent = only ? "Your picks, in community order" : `${rankName()} top ${Math.min(10, rows.length) || 10}`;
  $("copy-list").hidden = only || !rows.length;
  $("ranking").classList.toggle("only", only);
  let html = "", last = -1;
  rows.forEach((x, i) => {
    if (only ? !x.mine : !rankAll && i >= 10) return;
    if (i > last + 1) html += gap(last + 1, i);
    html += row(x, i); last = i;
  });
  if (only && last < rows.length - 1) html += gap(last + 1, rows.length);
  $("ranking").innerHTML = html || `<li class="top"><i></i><span>No one has voted for an album in this style yet.</span></li>`;
  $("rank-more").hidden = only || rows.length <= 10; $("rank-more").textContent = rankAll ? "Show the top 10 only" : `Show all ${rows.length} albums`;
  for (const b of document.querySelectorAll("[data-around]")) b.setAttribute("aria-pressed", !!b.dataset.around === around);
  drawWindow();
}
const gap = (from, to) => `<li class="gap"><button data-gap="${from}">${plural(to - from, "album")} ${!from ? "above" : to < ranked.length ? "in between" : "below"}</button></li>`;

/* ---------- your picks in the ranking ---------- */
/* One bar per ranked album, left to right (heights use a square-root scale so the long tail stays visible); your picks stand out and carry a pin with your own number. */
let ranked = [], pl = [], around = false, at = null, stripFor = null;
const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const placeOf = i => (pl[i] === pl[i - 1] || pl[i] === pl[i + 1] ? "Tied " : "") + nth(pl[i]);
const myRows = () => ranked.flatMap((x, i) => x.mine ? [i] : []);
const calm = matchMedia("(prefers-reduced-motion:reduce)");
/* Keep pins at least g apart while moving each as little as possible. */
function spread(xs, g, W) {
  const blocks = [];
  xs.forEach((x, i) => {
    let b = { sum: x - i * g, n: 1 };
    while (blocks.length && blocks.at(-1).sum / blocks.at(-1).n >= b.sum / b.n) { const p = blocks.pop(); b = { sum: p.sum + b.sum, n: p.n + b.n }; }
    blocks.push(b);
  });
  const most = Math.max(g / 2, W - g / 2 - (xs.length - 1) * g);
  return blocks.flatMap(b => Array(b.n).fill(b.sum / b.n)).map((y, i) => Math.min(most, Math.max(g / 2, y)) + i * g);
}
const PIN = 40, SKY = 78, LEAD = 22;
function drawStrip() {
  const n = ranked.length, mine = myRows(), any = results.rows.some(x => x.mine);
  $("strip").hidden = $("mine-head").hidden = !any || !n;
  if (!any || !n) return;
  const top = mine.filter(i => pl[i] <= 10).length;
  $("mine-sum").textContent = !mine.length ? "None of your picks are tagged with this style." :
    `${mine.length === 1 ? "One of your picks is" : `${mine.length} of your picks are`} in this ranking of ${n}, ${top || "none"} in the top ten.` + (mine.length > 1 ? ` They run from ${nth(pl[mine[0]])} to ${nth(pl[mine.at(-1)])}.` : "") + " The numbered pins are your own ranking.";
  document.querySelector("[data-around='1']").disabled = !mine.length;
  if (!ranked.some(x => keyOf(x.a, x.b) === at)) at = mine.length ? keyOf(ranked[mine[0]].a, ranked[mine[0]].b) : null;

  const W = $("track").clientWidth; if (!W) return;
  const slot = W / n, max = ranked[0].points, floor = SKY - LEAD - 2, cx = i => (i + .5) * slot;
  const tall = i => Math.max(3, Math.sqrt(ranked[i].points / max) * floor), bar = Math.min(24, slot > 4 ? slot - 1.5 : slot);
  const rect = (i, w) => { const x = Math.min(W - w, Math.max(0, cx(i) - w / 2)); return `M${x.toFixed(1)} ${SKY}v${-tall(i).toFixed(1)}h${w.toFixed(1)}V${SKY}Z`; };
  const pinX = spread(mine.map(cx), Math.min(PIN, W / Math.max(1, mine.length)), W);
  $("sky").setAttribute("viewBox", `0 0 ${W} ${SKY}`);
  $("sky").innerHTML = `<path class="rest" d="${ranked.map((x, i) => x.mine ? "" : rect(i, bar)).join("")}"/>` +
    mine.map((i, k) => `<g data-i="${i}" style="--k:${k}"><path class="lead" d="M${pinX[k].toFixed(1)} 0C${pinX[k].toFixed(1)} ${LEAD * .7} ${cx(i).toFixed(1)} ${LEAD * .3} ${cx(i).toFixed(1)} ${LEAD}V${(SKY - tall(i)).toFixed(1)}"/><path class="bar" d="${rect(i, Math.max(4, bar))}"/></g>`).join("");
  $("pins").innerHTML = mine.map((i, k) => `<button data-i="${i}" style="left:${pinX[k].toFixed(1)}px;width:${Math.min(PIN, W / mine.length).toFixed(1)}px;--k:${k}" aria-label="Your no. ${ranked[i].mine}, ${esc(ranked[i].a)}, ${esc(ranked[i].b)}: ${placeOf(i)}"><b>${ranked[i].mine}</b></button>`).join("");
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find(s => n / s <= W / 90) || 1000, ticks = [0];
  for (let t = step; t <= n; t += step) if (t > 1 && cx(t - 1) - cx(0) > 34) ticks.push(t - 1);
  if (ticks.at(-1) !== n - 1) { if (cx(n - 1) - cx(ticks.at(-1)) < 40 && ticks.length > 1) ticks.pop(); ticks.push(n - 1); }
  $("ticks").innerHTML = n > 1 ? ticks.map(i => `<span style="left:${Math.min(W - 12, Math.max(6, cx(i)))}px">${i + 1}</span>`).join("") : "";
  /* The entrance plays once per list, not every time the numbers refresh. */
  const id = `${rf.fam}/${rf.sub}`;
  if (stripFor !== id) { stripFor = id; $("track").classList.remove("enter"); $("track").getBoundingClientRect(); $("track").classList.add("enter"); }
  drawNow(); drawWindow();
}
const atIndex = () => ranked.findIndex(x => keyOf(x.a, x.b) === at);
function drawNow() {
  const i = atIndex(), x = ranked[i], mine = myRows();
  for (const e of $("track").querySelectorAll("[data-i]")) e.classList.toggle("on", +e.dataset.i === i);
  for (const b of $("pins").children) b.toggleAttribute("aria-current", +b.dataset.i === i);
  $("now-body").innerHTML = x ? `<span class="sig">${sigil(x.a)}</span><div><small>${x.mine ? `Your no. ${x.mine}` : "Not on your ballot"}</small><b>${esc(x.a)}</b><span>${esc(x.b)}</span></div><div class="spot"><b>${placeOf(i)}</b><small>${plural(x.points, "point")}</small></div>` : `<div><span>Drag along the bars to look through this list.</span></div>`;
  $("prev").disabled = !mine.some(m => m < i); $("next").disabled = !mine.some(m => m > i);
}
/* Outline the stretch of the ranking that is on screen. */
function drawWindow() {
  const box = $("window"), W = $("track").clientWidth, rows = $("ranking").children;
  if ($("strip").hidden || !W || around) { box.hidden = true; return; }
  const edge = $("strip").getBoundingClientRect().bottom, find = ok => { let lo = 0, hi = rows.length; while (lo < hi) { const m = lo + hi >> 1; ok(rows[m].getBoundingClientRect()) ? hi = m : lo = m + 1; } return lo; };
  const a = find(r => r.bottom > edge + 20), b = find(r => r.top > innerHeight - 20) - 1;
  box.hidden = b < a || !ranked.length; if (box.hidden) return;
  const slot = W / ranked.length, w = Math.max(10, (Math.min(b, ranked.length - 1) - a + 1) * slot);
  box.style.width = w + "px"; box.style.transform = `translateX(${Math.min(W - w, a * slot)}px)`;
}
function jump(i) {
  if (!ranked[i]) return;
  at = keyOf(ranked[i].a, ranked[i].b);
  const find = () => $("ranking").querySelector(`li[data-i="${i}"]`);
  if (!find()) { around = false; rankAll = true; drawRanking(); }
  drawNow();
  const li = find();
  li.style.scrollMarginTop = $("strip").offsetHeight + "px";
  li.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: "center" });
  li.classList.remove("hit"); li.getBoundingClientRect(); li.classList.add("hit");
}
$("pins").onclick = e => { const b = e.target.closest("button"); if (b) jump(+b.dataset.i); };
$("prev").onclick = () => jump(myRows().filter(i => i < atIndex()).at(-1));
$("next").onclick = () => jump(myRows().find(i => i > atIndex()));
$("strip").onkeydown = e => { const b = { ArrowLeft: "prev", ArrowRight: "next" }[e.key]; if (b && !$(b).disabled) { e.preventDefault(); $(b).click(); $("pins").querySelector("[aria-current]")?.focus({ preventScroll: true }); } };
function peek(e) {
  const box = $("track").getBoundingClientRect(), pin = e.target.closest?.("#pins button"), W = box.width, tip = $("tip");
  const i = pin ? +pin.dataset.i : Math.min(ranked.length - 1, Math.max(0, Math.floor((e.clientX - box.left) / W * ranked.length))), x = ranked[i];
  tip.innerHTML = `<b>${placeOf(i)}</b> ${esc(x.a)}, ${esc(x.b)}`; tip.classList.add("on");
  const half = tip.offsetWidth / 2; tip.style.left = Math.min(W - half, Math.max(half, (i + .5) * W / ranked.length)) + "px";
  return i;
}
const unpeek = () => $("tip").classList.remove("on");
$("track").onpointermove = peek; $("track").onpointerleave = unpeek;
$("sky").onpointerdown = e => { $("sky").setPointerCapture(e.pointerId); peek(e); };
$("sky").onpointerup = e => { const i = peek(e); if (e.pointerType !== "mouse") unpeek(); jump(i); };
$("sky").onpointercancel = unpeek;
for (const b of document.querySelectorAll("[data-around]")) b.onclick = () => {
  around = !!b.dataset.around; drawRanking();
  /* Bring the list up under the strip, or the change happens out of sight. */
  scrollTo({ top: scrollY + $("mine-head").getBoundingClientRect().top - 8, behavior: calm.matches ? "auto" : "smooth" });
};
$("ranking").onclick = e => { const b = e.target.closest("[data-gap]"); if (b) jump(+b.dataset.gap); };
let wf; addEventListener("scroll", () => { wf ||= requestAnimationFrame(() => { wf = 0; if (!$("rank-view").hidden) drawWindow(); }); }, { passive: true });
new ResizeObserver(() => { if (results && !$("rank-view").hidden) drawStrip(); }).observe($("strip"));
$("rank-genres").onclick = e => { const b = e.target.closest("button"); if (!b) return; const left = $("rank-genres").scrollLeft; rf = { fam: b.dataset.f || null, sub: null }; rankAll = false; drawResults(); $("rank-genres").scrollLeft = left; };
$("rank-sub").onchange = e => { rf.sub = e.target.value || null; rankAll = false; drawResults(); };
$("rank-more").onclick = () => { rankAll = !rankAll; drawRanking(); };
$("copy-list").onclick = () => { const rows = ranked.slice(0, 10); copy(`${rankName()} top ${rows.length}, metal albums of 2026\n(${plural(results.ballots, "ballot")})\n\n` + rows.map((x, i) => `${pl[i]}. ${x.a} – ${x.b} (${x.points} pts)`).join("\n"), "List copied, ready to paste"); };

/* ---------- views and start ---------- */
const view = () => location.hash === "#rankings" ? "rankings" : "pick";
function route() {
  const r = view() === "rankings";
  $("pick-view").hidden = r; $("rank-view").hidden = !r;
  $("tab-pick").toggleAttribute("aria-current", !r); $("tab-rank").toggleAttribute("aria-current", r);
  if (r) { scrollTo(0, 0); loadResults(); } else drawMap();
}
async function status() {
  try { const s = await rpc("aoty_status"); open = s.open; $("count").textContent = `${plural(s.ballots, "ballot")} in`; drawBallot(); } catch { $("count").textContent = ""; }
}
async function start() {
  const m = location.hash.match(/^#edit-([0-9a-f-]{36})$/i);
  if (m) {
    history.replaceState(null, "", location.pathname + "#pick");
    try {
      const mine = await rpc("aoty_mine", { p_token: m[1] });
      if (mine) { token = m[1]; voted = true; dirty = false; picks = mine.picks; $("name").value = mine.name; store.set("token", token); store.set("voted", true); store.set("dirty", false); store.set("picks", picks); store.set("name", mine.name); toast("Your ballot is loaded"); }
      else toast("That edit link doesn't match a ballot");
    } catch { toast("Your ballot didn't load. Open the link again."); }
  }
  const lists = new Set(ALBUMS.flatMap(x => x.s));
  $("about").textContent = `The catalogue holds ${ALBUMS.length} albums drawn from ${lists.size} published 2026 year-end lists, including ${["Metal Hammer", "Angry Metal Guy", "Rolling Stone", "Bandcamp Daily", "The Quietus"].filter(x => lists.has(x)).join(", ")}. Related artists are matched by shared subgenres. Your ballot is stored with the name you enter; only totals are shown to others.`;
  drawBallot(); drawList(); route(); status(); loadExtra();
}
addEventListener("hashchange", () => location.hash.startsWith("#edit-") ? start() : route());
let rw; new ResizeObserver(() => { clearTimeout(rw); rw = setTimeout(drawMap, 80); }).observe($("map"));
start();
}

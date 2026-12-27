import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { alike, check } from "./lookup.ts";

// Called by the page after a ballot is saved. Takes no input: it only works through write-ins already in the database.
const SITE = "https://emperorfrost.github.io/metal-top-ten-2026/albums.js";
const URL_ = Deno.env.get("SUPABASE_URL")!, KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };

async function rpc(fn: string, args: unknown) {
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "content-type": "application/json" }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r.json();
}
let albums: { a: string; b: string; t: string[]; c: string }[] = [], syncedAt = 0;
async function sync() {
  if (Date.now() - syncedAt < 600_000) return;
  const text = await (await fetch(SITE)).text();
  const list = JSON.parse(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
  if (list.length < 100) throw new Error("catalogue looks wrong");
  await rpc("aoty_sync", { p_albums: list });
  albums = list; syncedAt = Date.now();
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  try {
    await sync();
    const { items, left } = await rpc("aoty_claim", { p_limit: 3 });
    const known = [...albums, ...await rpc("aoty_extra", {})];
    let found = 0;
    for (const p of items) {
      const near = (q: { a: string; b: string }) => known.find((x) => alike(x.a, q.a) && alike(x.b, q.b));
      let v, dup = near({ a: p.artist, b: p.album });
      if (dup) v = { status: "found", detail: "already in the catalogue", album: dup };
      else {
        v = await check(p);
        if (v.album && (dup = near(v.album))) v.album = dup;
        else if (v.album) known.push(v.album);
      }
      if (v.status === "found") found++;
      await rpc("aoty_resolve", { p_key: p.key, p_status: v.status, p_detail: v.detail, p_album: v.album ?? null });
    }
    return reply({ checked: items.length, found, left });
  } catch (e) { console.error(e); return reply({ error: "lookup failed" }, 500); }
});

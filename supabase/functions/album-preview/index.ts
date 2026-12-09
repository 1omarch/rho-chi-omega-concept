// Fetches the preview picture of a Google Photos share link, so a photo album gets a cover automatically.
// Only a signed-in officer with the Gallery tool can use it, and it only ever talks to Google Photos.
// Deploy: Supabase dashboard > Edge Functions > Deploy a new function > Via Editor, name it album-preview.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const PAGE_HOSTS = ["photos.google.com", "photos.app.goo.gl"];

// follow redirects one step at a time, so the request can never be sent anywhere else
async function getPage(url: string) {
  for (let hop = 0; hop < 5; hop++) {
    const u = new URL(url);
    if (u.protocol !== "https:" || !PAGE_HOSTS.includes(u.hostname)) throw new Error("not a Google Photos link");
    const res = await fetch(u, { redirect: "manual", headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000) });
    const next = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && next) { url = new URL(next, u).href; continue; }
    if (!res.ok) throw new Error("the album page answered " + res.status);
    return (await res.text()).slice(0, 4_000_000);
  }
  throw new Error("too many redirects");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, req.headers.get("apikey") || Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false }, global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: allowed } = await sb.rpc("has_access", { p_area: "gallery" });
    if (allowed !== true) return reply({ error: "not allowed" }, 403);

    const { url } = await req.json();
    const page = await getPage(String(url ?? ""));
    const found = page.match(/<meta property="og:image" content="([^"]+)"/);
    if (!found) return reply({ error: "no preview picture" }, 404);
    const picture = new URL(found[1].replace(/&amp;/g, "&").split("=")[0] + "=w800-h800-c");
    if (picture.protocol !== "https:" || !picture.hostname.endsWith(".googleusercontent.com")) return reply({ error: "unexpected picture address" }, 502);

    const img = await fetch(picture, { signal: AbortSignal.timeout(15000) });
    if (!img.ok || !(img.headers.get("content-type") ?? "").startsWith("image/")) return reply({ error: "picture could not be read" }, 502);
    const bytes = new Uint8Array(await img.arrayBuffer());
    if (bytes.length > 3_000_000) return reply({ error: "picture is too large" }, 502);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return reply({ type: img.headers.get("content-type"), image: btoa(bin) });
  } catch (e) {
    return reply({ error: String((e as Error).message ?? e) }, 400);
  }
});

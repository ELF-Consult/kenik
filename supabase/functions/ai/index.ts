// Kenik - edge function ai
// Leest foto's van handboekpagina's uit en maakt leesteksten via de Claude-API, voor ingelogde ouders.
// Beveiliging: de gebruiker moet een geldige Supabase-sessie hebben (Authorization: Bearer <access token>) en ouder zijn
// van een gezin; per gezin geldt een maandlimiet (AI_LIMIT, standaard 40 aanvragen).
//
// Secrets: ANTHROPIC_API_KEY (verplicht), optioneel AI_MODEL (standaard claude-sonnet-5-5), AI_LIMIT.
// SUPABASE_URL, SUPABASE_ANON_KEY en SUPABASE_SERVICE_ROLE_KEY zijn standaard aanwezig.
//
// POST { prompt: string, images?: [{ media_type: "image/jpeg", data: "<base64>" }], max_tokens?: number }
//   -> { json: <geparseerd antwoord>, used: n, limit: n }
// POST { mode: "grade", lang, question, expected, given, note? }  (ouder of kind; telt niet mee voor de maandlimiet, goedkoop model)
//   -> { json: { verdict: "juist"|"bijna"|"fout", correct: "...", note: "..." } }
// Deploy met verify_jwt = false: de functie controleert de sessie zelf (zo geven we een nette foutmelding).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { verify } from "https://deno.land/x/djwt@v3.0.2/mod.ts";

const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const apiKey = Deno.env.get("ANTHROPIC_API_KEY") || "";
const model = Deno.env.get("AI_MODEL") || "claude-sonnet-5-5";
const gradeModel = Deno.env.get("AI_MODEL_GRADE") || "claude-haiku-5-5";
const jwtSecret = Deno.env.get("JWT_SECRET") || "";
const limit = parseInt(Deno.env.get("AI_LIMIT") || "40", 10);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!apiKey) return json({ error: "De AI-functie is nog niet ingesteld (ANTHROPIC_API_KEY ontbreekt)." }, 500);

  let body: any; try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const admin = createClient(url, service, { auth: { persistSession: false } });
  if (body.mode === "grade") return grade(req, body);

  // twee wegen: (a) ingelogde ouder, (b) gsm met een fototoken dat de laptop aanmaakte (QR)
  let familyId: string | undefined; let prompt = String(body.prompt || "").slice(0, 8000); let photoToken: string | null = null;
  if (body.token) {
    photoToken = String(body.token).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const { data: ps } = await admin.from("photo_sessions").select("*").eq("token", photoToken).maybeSingle();
    if (!ps) return json({ error: "Deze code is niet (meer) geldig. Klik op de laptop opnieuw op \"Foto met je gsm\"." }, 404);
    if (new Date(ps.expires_at) < new Date()) return json({ error: "Deze code is verlopen (15 minuten). Maak op de laptop een nieuwe." }, 410);
    familyId = ps.family_id; prompt = ps.prompt;
    await admin.from("photo_sessions").update({ status: "reading" }).eq("token", photoToken);
  } else {
    const auth = req.headers.get("authorization") || "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Log eerst in als ouder." }, 401);
    const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u, error: ue } = await asUser.auth.getUser();
    if (ue || !u?.user) return json({ error: "Je sessie is verlopen. Log opnieuw in." }, 401);
    const { data: fam } = await asUser.from("family_members").select("family_id").limit(1);
    familyId = fam?.[0]?.family_id;
    if (!familyId) return json({ error: "Geen gezin gevonden voor dit account." }, 403);
  }
  const fail = async (msg: string, status: number) => { if (photoToken) await admin.from("photo_sessions").update({ status: "error", error: msg }).eq("token", photoToken); return json({ error: msg }, status); };
  const images = Array.isArray(body.images) ? body.images.slice(0, 10) : [];
  if (!prompt) return fail("Geen opdracht.", 400);
  for (const im of images) {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(String(im.media_type)) || typeof im.data !== "string" || im.data.length > 6_000_000) return fail("Een foto is te groot of heeft een onbekend formaat.", 400);
  }

  // limiet per gezin per maand
  const { data: take, error: te } = await admin.rpc("ai_take", { p_family: familyId, p_limit: limit });
  if (te) return fail("Kon het gebruik niet registreren: " + te.message, 500);
  if (!take?.ok) return fail(`De maandlimiet van ${take?.limit ?? limit} foto's en teksten is bereikt voor jullie gezin. Volgende maand kan het weer.`, 429);

  // Claude aanroepen
  const content: any[] = images.map((im: any) => ({ type: "image", source: { type: "base64", media_type: im.media_type, data: im.data } }));
  content.push({ type: "text", text: prompt + "\n\nAntwoord uitsluitend met geldige JSON, zonder tekst ervoor of erna en zonder markdown." });
  let text = "";
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model, max_tokens: Math.min(8000, Number(body.max_tokens) || 4000), messages: [{ role: "user", content }] })
    });
    const d = await r.json();
    if (!r.ok) return fail("De AI gaf een fout: " + (d?.error?.message || r.status), 502);
    text = (d.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
  } catch (e) { return fail("De AI is niet bereikbaar: " + (e as Error).message, 502); }

  // JSON eruit halen, ook als er toch tekst rond staat
  let parsed: unknown = null;
  try { parsed = JSON.parse(text); } catch {
    const m = text.match(/[\[{][\s\S]*[\]}]/); if (m) { try { parsed = JSON.parse(m[0]); } catch { /* valt hieronder */ } }
  }
  if (parsed === null) return fail("Het antwoord was niet leesbaar. Probeer een scherpere foto.", 502);
  if (photoToken) await admin.from("photo_sessions").update({ status: "done", result: parsed }).eq("token", photoToken);
  return json({ json: parsed, used: take.used, limit: take.limit });
});

// ---------- verbeteren van een open antwoord (zin) ----------
// Wie: een ingelogde ouder, of een kind met een kindtoken (JWT met role "child", getekend met JWT_SECRET door child-login).
async function whoIs(req: Request): Promise<boolean> {
  const auth = req.headers.get("authorization") || "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7);
  try {
    if (jwtSecret) {
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(jwtSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
      const p: any = await verify(token, key); if (p && (p.role === "child" || p.role === "authenticated")) return true;
    }
  } catch { /* geen kindtoken of andere sleutel: probeer als ouder */ }
  const asUser = createClient(url, anon, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await asUser.auth.getUser();
  return !!u?.user;
}
async function grade(req: Request, body: any) {
  if (!(await whoIs(req))) return json({ error: "Niet ingelogd." }, 401);
  const q = String(body.question || "").slice(0, 600), exp = String(body.expected || "").slice(0, 400), given = String(body.given || "").slice(0, 400), note = String(body.note || "").slice(0, 400);
  const lang = ({ fr: "Frans", en: "Engels", nl: "Nederlands", la: "Latijn" } as any)[String(body.lang || "")] || "de vreemde taal";
  if (!q || !exp || !given) return json({ error: "Onvolledig." }, 400);
  const prompt = `Je verbetert één antwoord van een leerling uit de lagere school (Vlaanderen) op een vraag ${lang}.
Vraag: ${q}
Modelantwoord: ${exp}${note ? "\nAandachtspunt van de leerkracht: " + note : ""}
Antwoord van de leerling: ${given}

Beoordeel het antwoord van de leerling:
- "juist": inhoudelijk en grammaticaal juist, ook als het anders geformuleerd is dan het modelantwoord (een andere juiste zin met dezelfde betekenis telt als juist).
- "bijna": de betekenis klopt en het is bijna goed, maar er is een kleine fout: een accent, een hoofdletter, een apostrof, een enkele letter, of de overeenkomst (accord) van één woord. Noem de fout.
- "fout": een ander woord, een verkeerde werkwoordsvorm, een ontbrekend woord, een verkeerd lidwoord, of een zin die niet klopt.
Geef "correct": de juiste zin, het liefst zo dicht mogelijk bij wat de leerling schreef. Geef "note": één korte zin in het Nederlands voor een kind van 10 tot 12 jaar die zegt wat er fout was en waarom (bv. "lunettes is vrouwelijk meervoud, dus vieilles"). Bij "juist" mag "note" leeg zijn.
Antwoord uitsluitend met JSON: {"verdict": "juist|bijna|fout", "correct": "...", "note": "..."}`;
  let text = "";
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: gradeModel, max_tokens: 300, messages: [{ role: "user", content: prompt }] })
    });
    const d = await r.json();
    if (!r.ok) return json({ error: "De AI gaf een fout: " + (d?.error?.message || r.status) }, 502);
    text = (d.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("");
  } catch (e) { return json({ error: "De AI is niet bereikbaar: " + (e as Error).message }, 502); }
  let parsed: any = null;
  try { parsed = JSON.parse(text); } catch { const m = text.match(/\{[\s\S]*\}/); if (m) { try { parsed = JSON.parse(m[0]); } catch { /* hieronder */ } } }
  if (!parsed || !/^(juist|bijna|fout)$/.test(String(parsed.verdict))) return json({ error: "Het antwoord van de AI was niet leesbaar." }, 502);
  return json({ json: { verdict: parsed.verdict, correct: String(parsed.correct || exp), note: String(parsed.note || "") } });
}

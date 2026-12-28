import http from "node:http";
import { zipSync } from "fflate";
import { buildSampleFit } from "./garminFit.test.mjs";
import assert from "node:assert/strict";
import { isPathAllowed, obtainToken, garminGet, summarizeActivity, GARMIN_HOST, GARMIN_TOKEN_PATH } from "../netlify/lib/garmin.js";

// caminhos
assert.equal(isPathAllowed("/activitylist-service/activities/search/activities?start=0&limit=5"), true);
assert.equal(isPathAllowed("/activity-service/activity/123/exerciseSets"), true);
assert.equal(isPathAllowed("/wellness-service/wellness/dailyHeartRate?date=2026-12-27"), true);
assert.equal(isPathAllowed("/download-service/files/activity/1"), false); // binário, fora da lista
assert.equal(isPathAllowed("/personalapitoken-service/personal-api/personal-api-key/token"), false);
assert.equal(isPathAllowed("/activity-service/../admin"), false);
assert.equal(isPathAllowed("//evil.com/activity-service/x"), false);
assert.equal(isPathAllowed("https://evil.com/activity-service/x"), false);
assert.equal(isPathAllowed("/activity-service/x@evil"), false);
assert.equal(isPathAllowed(undefined), false);

// token: chave ausente
let r = await obtainToken("   ");
assert.equal(r.ok, false);
assert.match(r.error, /GARMIN_API_KEY/);

// token: sucesso (texto puro), chave com espaços é aparada e o cabeçalho é ApiKey
let seen;
const okFetch = async (url, opts) => { seen = { url, opts }; return new Response(" jwt.token.value \n", { status: 200 }); };
r = await obtainToken("  minha-chave \n", { fetchImpl: okFetch });
assert.deepEqual([r.ok, r.token], [true, "jwt.token.value"]);
assert.equal(seen.url, GARMIN_HOST + GARMIN_TOKEN_PATH);
assert.equal(seen.opts.method, "POST");
assert.equal(seen.opts.headers.Authorization, "ApiKey minha-chave");

// token: chave recusada
r = await obtainToken("x", { fetchImpl: async () => new Response("denied", { status: 401 }) });
assert.equal(r.ok, false);
assert.equal(r.status, 401);
assert.match(r.error, /expirado|expirar/);

// GET: JSON, texto e truncamento; o token vai em Bearer
let hdr;
let g = await garminGet("tok", "/a", { fetchImpl: async (u, o) => { hdr = o.headers; return new Response('[{"activityId":1}]', { status: 200 }); } });
assert.equal(hdr.Authorization, "Bearer tok");
assert.deepEqual(g.body, [{ activityId: 1 }]);
assert.equal(g.ok, true);
g = await garminGet("tok", "/a", { fetchImpl: async () => new Response("não é json", { status: 404 }) });
assert.equal(g.status, 404);
assert.equal(g.body, "não é json");
g = await garminGet("tok", "/a", { maxChars: 10, fetchImpl: async () => new Response(JSON.stringify({ x: "y".repeat(100) }), { status: 200 }) });
assert.equal(g.truncated, true);

// resumo
assert.equal(summarizeActivity(null), null);
const s = summarizeActivity({ activityId: 9, activityName: "Musculação", activityType: { typeKey: "strength_training" }, startTimeLocal: "2026-12-27 07:00:00", duration: 3600, averageHR: 110, maxHR: 150, calories: 320, totalSets: 20, totalReps: 200 });
assert.deepEqual(s, { id: 9, nome: "Musculação", tipo: "strength_training", inicio: "2026-12-27 07:00:00", duracao_s: 3600, distancia_m: null, fc_media: 110, fc_maxima: 150, calorias: 320, series_total: 20, repeticoes_total: 200 });


// ---- handler garmin-test contra Supabase falso e Garmin falsa ----
const server = http.createServer((req, res) => {
  res.setHeader("content-type", "application/json");
  if (req.url.startsWith("/auth/v1/user")) {
    const a = req.headers.authorization || "";
    if (a === "Bearer good") return res.end(JSON.stringify({ id: "u1", email: "halysson@example.com" }));
    if (a === "Bearer other") return res.end(JSON.stringify({ id: "u2", email: "intruso@example.com" }));
    res.statusCode = 401; return res.end("{}");
  }
  res.statusCode = 404; res.end("{}");
});
await new Promise((r) => server.listen(0, r));
process.env.VITE_SUPABASE_URL = `http://127.0.0.1:${server.address().port}`;
process.env.VITE_SUPABASE_ANON_KEY = "anon";
process.env.ALLOWED_EMAILS = "halysson@example.com";
process.env.GARMIN_API_KEY = "chave-secreta-123";

const garminCalls = [];
let garminTokenStatus = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.startsWith(GARMIN_HOST)) {
    garminCalls.push({ url: u, auth: opts?.headers?.Authorization });
    if (u.endsWith(GARMIN_TOKEN_PATH)) return new Response(garminTokenStatus === 200 ? "TOKEN123" : "no", { status: garminTokenStatus });
    if (u.includes("/activitylist-service/")) return new Response(JSON.stringify([{ activityId: 77, activityName: "Musculação", activityType: { typeKey: "strength_training" }, duration: 3000, averageHR: 105 }]), { status: 200 });
    if (u.endsWith("/exerciseSets")) return new Response(JSON.stringify({ exerciseSets: [{ sets: 3 }] }), { status: 200 });
    if (u.includes("/activity-service/activity/77")) return new Response(JSON.stringify({ activityId: 77, activityUUID: { uuid: "x" }, userProfileId: 5, summaryDTO: { calories: 218 }, metadataDTO: { manufacturer: "GARMIN", userInfoDto: { fullname: "Fulano de Tal", profileImageUrlLarge: "https://x/y.jpg" } } }), { status: 200 });
    if (u.endsWith("/download-service/files/activity/77")) return new Response(zipSync({ "77_ACTIVITY.fit": buildSampleFit() }), { status: 200, headers: { "content-type": "application/zip" } });
    if (u.endsWith("/download-service/files/activity/88")) return new Response("nope", { status: 404 });
    if (u.endsWith("/download-service/files/activity/99")) return new Response(zipSync({ "a.txt": new Uint8Array([1, 2, 3]) }), { status: 200 });
    return new Response("{}", { status: 404 });
  }
  return realFetch(url, opts);
};

const { handler } = await import("../netlify/functions/garmin-test.js");
const post = (token, body) => handler({ httpMethod: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) });

assert.equal((await handler({ httpMethod: "GET", headers: {} })).statusCode, 405);
assert.equal((await post("bad", {})).statusCode, 401);
assert.equal((await post("other", {})).statusCode, 403);

let out = await post("good", { limit: 3 });
assert.equal(out.statusCode, 200);
let body = JSON.parse(out.body);
assert.equal(body.modo, "lista");
assert.equal(body.total, 1);
assert.equal(body.resumo[0].tipo, "strength_training");
assert.ok(body.camposDaPrimeira.includes("activityName"));
assert.ok(garminCalls.some((c) => c.url.endsWith(GARMIN_TOKEN_PATH) && c.auth === "ApiKey chave-secreta-123"));
assert.ok(garminCalls.some((c) => c.url.includes("limit=3") && c.auth === "Bearer TOKEN123"));
assert.ok(!out.body.includes("chave-secreta-123") && !out.body.includes("TOKEN123"), "não pode vazar chave nem token");

out = await post("good", { limit: 999 });
assert.ok(garminCalls.some((c) => c.url.includes("limit=30")), "limite máximo 30");

out = await post("good", { activityId: "77" });
body = JSON.parse(out.body);
assert.equal(body.modo, "detalhe");
assert.equal(body.exerciseSets.status, 200);
assert.equal((await post("good", { activityId: "77; drop" })).statusCode, 400);
// o detalhe não devolve nome, foto nem ids de perfil
assert.ok(!out.body.includes("Fulano") && !out.body.includes("profileImage") && !out.body.includes("userProfileId") && !out.body.includes("uuid"));
assert.ok(out.body.includes('"calories":218'));

// arquivo FIT
out = await post("good", { fitActivityId: "77" });
body = JSON.parse(out.body);
assert.equal(body.modo, "fit");
assert.equal(body.fit.valido, true);
assert.equal(body.fit.totalSeries, 2);
assert.equal(body.fit.series[0].repeticoes, 12);
assert.equal(body.fit.sessao.fc_media, 111);
assert.ok(garminCalls.some((c) => c.url.endsWith("/download-service/files/activity/77") && c.auth === "Bearer TOKEN123"));
out = await post("good", { fitActivityId: "88" });
body = JSON.parse(out.body);
assert.equal(body.ok, false);
assert.equal(body.status, 404);
out = await post("good", { fitActivityId: "99" });
assert.equal(JSON.parse(out.body).fit.valido, false);
assert.equal((await post("good", { fitActivityId: "1/../2" })).statusCode, 400);

// lista compacta (usada pelo botão Importar) não traz o JSON bruto
out = await post("good", { limit: 20, compact: true });
body = JSON.parse(out.body);
assert.equal(body.total, 1);
assert.equal("bruto" in body, false);
assert.ok(garminCalls.some((c) => c.url.includes("limit=20")));

out = await post("good", { path: "/hrv-service/hrv/2026-12-27" });
assert.equal(JSON.parse(out.body).modo, "path");
assert.equal((await post("good", { path: "/download-service/files/activity/1" })).statusCode, 400);

// chave recusada pela Garmin
garminTokenStatus = 401;
out = await post("good", {});
assert.equal(out.statusCode, 502);
assert.match(JSON.parse(out.body).error, /recusou a chave/);

// sem chave configurada
garminTokenStatus = 200;
delete process.env.GARMIN_API_KEY;
out = await post("good", {});
assert.equal(out.statusCode, 500);
assert.match(JSON.parse(out.body).error, /GARMIN_API_KEY/);

server.close();
console.log("garmin.test.mjs ok");

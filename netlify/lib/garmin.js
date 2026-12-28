// Garmin Connect Personal API (lançada em out/2026): chave pessoal -> token de 24 h -> GET nos dados.
// A chave (GARMIN_API_KEY) fica só nas variáveis de ambiente do Netlify; nunca vai para o navegador.

export const GARMIN_HOST = "https://personal.connectapi.garmin.com";
export const GARMIN_TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";

// Só estes prefixos podem ser consultados pelo modo "path" (evita usar a function como proxy aberto).
export const ALLOWED_PATH_PREFIXES = [
  "/activity-service/",
  "/activitylist-service/",
  "/biometric-service/",
  "/fitnessage-service/",
  "/goal-service/",
  "/hrv-service/",
  "/sleep-service/",
  "/usersummary-service/",
  "/userprofile-service/",
  "/weight-service/",
  "/wellness-service/",
  "/wellnessactivity-service/",
];

export function isPathAllowed(path) {
  if (typeof path !== "string" || path.length > 300) return false;
  if (!/^\/[A-Za-z0-9\-._~\/?=&%:,]+$/.test(path)) return false;
  if (path.includes("..") || path.includes("//")) return false;
  return ALLOWED_PATH_PREFIXES.some((p) => path.startsWith(p));
}

/** Troca a chave pessoal por um token (a resposta é texto puro, não JSON). */
export async function obtainToken(apiKey, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const key = String(apiKey || "").trim();
  if (!key) return { ok: false, status: 0, error: "GARMIN_API_KEY não configurada no Netlify." };
  const response = await fetchImpl(GARMIN_HOST + GARMIN_TOKEN_PATH, {
    method: "POST",
    headers: { Authorization: `ApiKey ${key}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = (await response.text().catch(() => "")).trim();
  if (!response.ok || !text) {
    return {
      ok: false,
      status: response.status,
      error: `A Garmin recusou a chave (HTTP ${response.status}). Ela pode ter expirado, sido apagada ou estar colada incorretamente no Netlify.`,
    };
  }
  return { ok: true, token: text };
}

/** GET autenticado. Devolve { status, body } com o corpo já interpretado (JSON ou texto) e limitado. */
export async function garminGet(token, path, { fetchImpl = fetch, timeoutMs = 8000, maxChars = 200000 } = {}) {
  const response = await fetchImpl(GARMIN_HOST + path, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text().catch(() => "");
  let body;
  try { body = JSON.parse(text); } catch (e) { body = text; }
  let truncated = false;
  if (text.length > maxChars) {
    truncated = true;
    body = typeof body === "string" ? body.slice(0, maxChars) : { aviso: "resposta grande demais, truncada", inicio: text.slice(0, maxChars) };
  }
  return { status: response.status, ok: response.ok, truncated, body };
}

/** GET binário (arquivo .FIT em .zip). Devolve { status, ok, bytes, contentType }. */
export async function garminGetBinary(token, path, { fetchImpl = fetch, timeoutMs = 9000, maxBytes = 8 * 1024 * 1024 } = {}) {
  const response = await fetchImpl(GARMIN_HOST + path, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const buf = new Uint8Array(await response.arrayBuffer().catch(() => new ArrayBuffer(0)));
  return {
    status: response.status,
    ok: response.ok,
    contentType: response.headers?.get?.("content-type") || null,
    bytes: buf.length > maxBytes ? buf.slice(0, 0) : buf,
    tooBig: buf.length > maxBytes,
    size: buf.length,
  };
}

/** Tira dados pessoais (nome, foto, ids de perfil) antes de devolver um detalhe ao navegador. */
export function redactActivity(body) {
  if (!body || typeof body !== "object") return body;
  const out = JSON.parse(JSON.stringify(body));
  delete out.userProfileId;
  delete out.activityUUID;
  if (out.metadataDTO && typeof out.metadataDTO === "object") delete out.metadataDTO.userInfoDto;
  return out;
}

/** Resumo compacto de uma atividade (os nomes dos campos seguem o formato do Garmin Connect). */
export function summarizeActivity(a) {
  if (!a || typeof a !== "object") return null;
  const pick = (v) => (v === undefined ? null : v);
  return {
    id: pick(a.activityId),
    nome: pick(a.activityName),
    tipo: pick(a.activityType?.typeKey),
    inicio: pick(a.startTimeLocal),
    duracao_s: pick(a.duration),
    distancia_m: pick(a.distance),
    fc_media: pick(a.averageHR),
    fc_maxima: pick(a.maxHR),
    calorias: pick(a.calories),
    series_total: pick(a.totalSets),
    repeticoes_total: pick(a.totalReps),
  };
}

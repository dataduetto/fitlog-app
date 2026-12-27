import { authenticate, json } from "../lib/anthropic.js";
import { garminGet, isPathAllowed, obtainToken, summarizeActivity } from "../lib/garmin.js";

// Teste de conexão com a Garmin Connect Personal API. Somente leitura, só para o seu e-mail
// (mesma autenticação e ALLOWED_EMAILS das outras functions). Nunca devolve a chave nem o token.
//
// POST { limit }        -> últimas atividades (padrão 5, máximo 10)
// POST { activityId }   -> detalhe da atividade + tentativa de séries da musculação
// POST { path }         -> GET direto em um endpoint documentado (lista de prefixos em ../lib/garmin.js)

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "Method not allowed" });

  const auth = await authenticate(event);
  if (auth.error) return auth.error;

  let payload;
  try { payload = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "JSON inválido." }); }

  try {
    const t = await obtainToken(process.env.GARMIN_API_KEY);
    if (!t.ok) return json(t.status === 0 ? 500 : 502, { error: t.error, garminStatus: t.status });

    if (payload.path !== undefined) {
      if (!isPathAllowed(payload.path)) return json(400, { error: "Caminho não permitido." });
      return json(200, { modo: "path", path: payload.path, ...(await garminGet(t.token, payload.path)) });
    }

    if (payload.activityId !== undefined) {
      const id = String(payload.activityId);
      if (!/^\d{1,20}$/.test(id)) return json(400, { error: "activityId inválido." });
      const [detail, exerciseSets] = await Promise.all([
        garminGet(t.token, `/activity-service/activity/${id}`),
        garminGet(t.token, `/activity-service/activity/${id}/exerciseSets`),
      ]);
      return json(200, { modo: "detalhe", activityId: id, detail, exerciseSets });
    }

    const limit = Math.max(1, Math.min(10, Math.floor(Number(payload.limit) || 5)));
    const list = await garminGet(t.token, `/activitylist-service/activities/search/activities?start=0&limit=${limit}`);
    const raw = Array.isArray(list.body) ? list.body : [];
    return json(list.ok ? 200 : 502, {
      modo: "lista",
      garminStatus: list.status,
      total: raw.length,
      resumo: raw.map(summarizeActivity),
      camposDaPrimeira: raw[0] ? Object.keys(raw[0]) : [],
      bruto: list.ok ? raw : list.body,
    });
  } catch (e) {
    if (e && (e.name === "TimeoutError" || e.name === "AbortError")) {
      return json(504, { error: "A Garmin demorou demais para responder. Tente de novo em instantes." });
    }
    return json(502, { error: "Falha ao contactar a Garmin.", detail: String(e && e.message ? e.message : e) });
  }
};

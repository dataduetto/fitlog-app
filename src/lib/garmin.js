import { supabase } from "./supabaseClient";

/** Teste de conexão com a Garmin (a chave fica no servidor). payload: { limit } | { activityId } | { path } */
export async function garminTest(payload = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sessão expirada. Faça login novamente.");
  const response = await fetch("/.netlify/functions/garmin-test", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(payload),
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch (e) { data = { error: text || `HTTP ${response.status}` }; }
  if (!response.ok) throw new Error(data.error || `Falha (${response.status})`);
  return data;
}

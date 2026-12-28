// Converte uma atividade do Garmin (resumo devolvido por garmin-test) nos campos do Registro.
// Só preenche o rascunho: quem confere e salva é você.

const RUN = new Set(["running", "treadmill_running", "trail_running", "track_running", "virtual_run"]);
const WALK = new Set(["walking", "hiking", "casual_walking", "speed_walking"]);

export function tipoCardio(typeKey) {
  if (RUN.has(typeKey)) return "corrida";
  if (WALK.has(typeKey)) return "caminhada";
  if (typeKey === "indoor_cycling") return "spinning";
  if (typeKey === "cycling" || typeKey === "road_biking" || typeKey === "mountain_biking" || typeKey === "gravel_cycling") return "bicicleta";
  if (typeKey === "elliptical") return "eliptico";
  return "outro";
}

/** Pace em min/km ("5:30"); vazio se a distância for pequena demais para fazer sentido. */
export function paceFrom(distanciaM, duracaoS) {
  if (!(distanciaM >= 200) || !(duracaoS > 0)) return "";
  const secPerKm = duracaoS / (distanciaM / 1000);
  let min = Math.floor(secPerKm / 60);
  let sec = Math.round(secPerKm - min * 60);
  if (sec === 60) { min += 1; sec = 0; }
  return `${min}:${String(sec).padStart(2, "0")}`;
}

/** Data (AAAA-MM-DD) do início, no horário local do relógio. */
export function activityDate(a) {
  return typeof a?.inicio === "string" ? a.inicio.slice(0, 10) : "";
}

export function activitiesOnDate(resumo, dateISO) {
  return (resumo || []).filter((a) => a && activityDate(a) === dateISO);
}

const str = (v) => (v == null || !Number.isFinite(Number(v)) ? "" : String(Math.round(Number(v))));

/** { kind: "forca" | "cardio", fields } com textos prontos para os campos do Registro. */
export function garminToFields(a) {
  if (!a) return null;
  const minutos = a.duracao_s > 0 ? String(Math.max(1, Math.round(a.duracao_s / 60))) : "";
  const base = { duracao: minutos, hr_avg: str(a.fc_media), hr_max: str(a.fc_maxima), calorias: str(a.calorias) };
  if (a.tipo === "strength_training") return { kind: "forca", fields: base };
  const tipo = tipoCardio(a.tipo);
  const pace = tipo === "corrida" || tipo === "caminhada" ? paceFrom(a.distancia_m, a.duracao_s) : "";
  return { kind: "cardio", fields: { ...base, tipo, pace } };
}

export function describeActivity(a) {
  const min = a.duracao_s > 0 ? `${Math.round(a.duracao_s / 60)} min` : "—";
  const km = a.distancia_m >= 200 ? ` · ${(a.distancia_m / 1000).toFixed(2).replace(".", ",")} km` : "";
  const hora = typeof a.inicio === "string" && a.inicio.length >= 16 ? a.inicio.slice(11, 16) : "";
  return `${hora ? hora + " · " : ""}${min}${km}${a.fc_media ? ` · FC ${Math.round(a.fc_media)}` : ""}${a.calorias ? ` · ${Math.round(a.calorias)} kcal` : ""}`;
}

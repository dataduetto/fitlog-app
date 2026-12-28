// Lê o arquivo .FIT de uma atividade (baixado da Garmin Personal API) e devolve só o que interessa
// para saber se há séries/exercícios da musculação. Roda no servidor; nada é gravado.
import { unzipSync } from "fflate";
import { Decoder, Stream } from "@garmin/fitsdk";

/** A Garmin entrega o arquivo dentro de um .zip; aceita também o .fit puro. */
export function extractFitBytes(bytes) {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes);
    const name = Object.keys(files).find((n) => /\.fit$/i.test(n));
    return name ? files[name] : null;
  }
  return bytes;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const iso = (v) => (v instanceof Date && !Number.isNaN(v.getTime()) ? v.toISOString() : null);

export function summarizeFit(bytes) {
  const stream = Stream.fromByteArray(Array.from(bytes));
  if (!Decoder.isFIT(stream)) return { valido: false, erro: "O arquivo baixado não é um .FIT." };
  const decoder = new Decoder(stream);
  const { messages, errors } = decoder.read();

  const tipos = {};
  for (const [k, v] of Object.entries(messages)) tipos[k] = Array.isArray(v) ? v.length : 1;

  const s = (messages.sessionMesgs || [])[0] || null;
  const sessao = s && {
    esporte: s.sport ?? null,
    subesporte: s.subSport ?? null,
    tempo_total_s: num(s.totalElapsedTime),
    tempo_timer_s: num(s.totalTimerTime),
    fc_media: num(s.avgHeartRate),
    fc_maxima: num(s.maxHeartRate),
    calorias: num(s.totalCalories),
  };

  const series = (messages.setMesgs || []).map((m) => ({
    tipo: m.setType ?? null, // "active" ou "rest"
    inicio: iso(m.startTime),
    duracao_s: num(m.duration),
    repeticoes: num(m.repetitions),
    carga_kg: num(m.weight),
    categoria: m.category ?? null,
    subcategoria: m.categorySubtype ?? null,
    indice: num(m.messageIndex),
  }));

  const titulos = (messages.exerciseTitleMesgs || []).map((m) => ({
    categoria: m.exerciseCategory ?? null,
    nome: m.exerciseName ?? null,
    titulo: m.wktStepName ?? null,
  }));

  return {
    valido: true,
    erros: (errors || []).slice(0, 3).map(String),
    tiposDeMensagem: tipos,
    sessao,
    totalSeries: series.filter((x) => x.tipo === "active").length,
    series: series.slice(0, 80),
    titulos: titulos.slice(0, 40),
  };
}

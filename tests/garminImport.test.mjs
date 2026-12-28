import assert from "node:assert/strict";
import { tipoCardio, paceFrom, activityDate, activitiesOnDate, garminToFields, describeActivity } from "../src/lib/garminImport.js";

assert.equal(tipoCardio("treadmill_running"), "corrida");
assert.equal(tipoCardio("walking"), "caminhada");
assert.equal(tipoCardio("indoor_cycling"), "spinning");
assert.equal(tipoCardio("cycling"), "bicicleta");
assert.equal(tipoCardio("elliptical"), "eliptico");
assert.equal(tipoCardio("indoor_cardio"), "outro");
assert.equal(tipoCardio(undefined), "outro");

assert.equal(paceFrom(1500, 900), "10:00");            // 15 min em 1,5 km
assert.equal(paceFrom(5000, 1650), "5:30");
assert.equal(paceFrom(1000, 359.7), "6:00");           // arredonda 5:59,7 para 6:00 sem gerar 5:60
assert.equal(paceFrom(100, 60), "");                   // distância curta demais
assert.equal(paceFrom(0, 600), "");
assert.equal(paceFrom(null, 600), "");

assert.equal(activityDate({ inicio: "2026-12-27 16:10:45" }), "2026-12-27");
assert.equal(activityDate({ inicio: "2026-12-22T18:32:30.0" }), "2026-12-22");
assert.equal(activityDate({}), "");

const lista = [
  { id: 1, tipo: "indoor_cardio", inicio: "2026-12-27 16:10:45", duracao_s: 3960, fc_media: 104, fc_maxima: 130, calorias: 352 },
  { id: 2, tipo: "strength_training", inicio: "2026-12-22 18:32:30", duracao_s: 1951.9, fc_media: 111.4, fc_maxima: 148, calorias: 218 },
  { id: 3, tipo: "treadmill_running", inicio: "2026-12-22 19:06:20", duracao_s: 900, distancia_m: 1500, fc_media: 146, fc_maxima: 165, calorias: 182 },
  null,
];
assert.deepEqual(activitiesOnDate(lista, "2026-12-22").map((a) => a.id), [2, 3]);
assert.deepEqual(activitiesOnDate(lista, "2026-01-01"), []);
assert.deepEqual(activitiesOnDate(undefined, "2026-12-22"), []);

assert.deepEqual(garminToFields(lista[1]), { kind: "forca", fields: { duracao: "33", hr_avg: "111", hr_max: "148", calorias: "218" } });
assert.deepEqual(garminToFields(lista[2]), { kind: "cardio", fields: { duracao: "15", hr_avg: "146", hr_max: "165", calorias: "182", tipo: "corrida", pace: "10:00" } });
assert.deepEqual(garminToFields(lista[0]), { kind: "cardio", fields: { duracao: "66", hr_avg: "104", hr_max: "130", calorias: "352", tipo: "outro", pace: "" } });
assert.deepEqual(garminToFields({ tipo: "strength_training" }).fields, { duracao: "", hr_avg: "", hr_max: "", calorias: "" });
assert.equal(garminToFields(null), null);

assert.equal(describeActivity(lista[2]), "19:06 · 15 min · 1,50 km · FC 146 · 182 kcal");
console.log("garminImport ok");

import assert from "node:assert/strict";
import { Encoder, Profile } from "@garmin/fitsdk";
import { zipSync } from "fflate";
import { extractFitBytes, summarizeFit } from "../netlify/lib/garminFit.js";

// monta um .FIT de musculação como o relógio faria: 2 séries ativas, 1 descanso, 1 sessão
export function buildSampleFit() {
  const enc = new Encoder();
  const t0 = new Date("2026-12-22T21:32:30Z");
  enc.onMesg(Profile.MesgNum.FILE_ID, { manufacturer: "garmin", product: 1, timeCreated: t0, type: "activity" });
  enc.onMesg(Profile.MesgNum.SET, { messageIndex: 0, timestamp: t0, startTime: t0, duration: 40, repetitions: 12, weight: 20, setType: "active", category: ["benchPress"] });
  enc.onMesg(Profile.MesgNum.SET, { messageIndex: 1, timestamp: t0, startTime: t0, duration: 60, setType: "rest" });
  enc.onMesg(Profile.MesgNum.SET, { messageIndex: 2, timestamp: t0, startTime: t0, duration: 38, repetitions: 10, setType: "active", category: ["row"] });
  enc.onMesg(Profile.MesgNum.SESSION, { timestamp: t0, startTime: t0, sport: "training", subSport: "strengthTraining", totalElapsedTime: 1951.9, totalTimerTime: 863.3, avgHeartRate: 111, maxHeartRate: 148, totalCalories: 218 });
  return enc.close();
}
const fit = buildSampleFit();

// .fit puro e .fit dentro de .zip dão o mesmo resultado
assert.equal(extractFitBytes(fit).length, fit.length);
const zipped = zipSync({ "25478083851_ACTIVITY.fit": fit });
assert.equal(zipped[0], 0x50);
assert.equal(extractFitBytes(zipped).length, fit.length);
assert.equal(extractFitBytes(zipSync({ "leia-me.txt": new Uint8Array([65, 66, 67]) })), null);
assert.equal(extractFitBytes(new Uint8Array(3)), null);

const r = summarizeFit(extractFitBytes(zipped));
assert.equal(r.valido, true);
assert.equal(r.tiposDeMensagem.setMesgs, 3);
assert.equal(r.totalSeries, 2);
assert.equal(r.series[0].repeticoes, 12);
assert.equal(r.series[0].carga_kg, 20);
assert.deepEqual(r.series[0].categoria, ["benchPress"]);
assert.equal(r.series[1].tipo, "rest");
assert.equal(r.sessao.fc_media, 111);
assert.equal(r.sessao.calorias, 218);
assert.equal(r.sessao.subesporte, "strengthTraining");

// arquivo que não é FIT
const bad = summarizeFit(new Uint8Array(40));
assert.equal(bad.valido, false);

console.log("garminFit ok");

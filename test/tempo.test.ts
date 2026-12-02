import { describe, expect, it } from "vitest";
import { buildTempo, msToPos, posToMs } from "../src";

describe("譜面の位置 ↔ 時刻", () => {
  // 120 BPM で 4 拍（128）進んだところから 240 BPM
  const tempo = buildTempo(120, [[128, 240]]);

  it("BPM の変わり目の前後で、区間ごとの BPM で進む", () => {
    expect(posToMs(tempo, 128)).toBe(2000);
    expect(posToMs(tempo, 160)).toBe(2250);
    expect(posToMs(tempo, -32)).toBe(-500);
  });

  it("時刻 → 位置は、位置 → 時刻の逆", () => {
    for (const p of [-10, 0, 64, 128, 200]) expect(msToPos(tempo, posToMs(tempo, p))).toBeCloseTo(p, 6);
  });
});

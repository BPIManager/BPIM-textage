import { describe, expect, it } from "vitest";
import { indexSongs, searchSongs } from "../src";
import type { TextageSong } from "../src";

const song = (tag: string, title: string, artist: string, subtitle = ""): TextageSong => ({ tag, version: 33, genre: "", artist, title, subtitle });
const index = indexSongs([
  song("icarus", "ICARUS", "Eagle"),
  song("brokensw", "Broken Sword", "金獅子 VS 麒麟"),
  song("broken", "Broken", "dj TAKA feat.AiMEE"),
  song("27thsty", "27th style", '三代目 "dj TAKA & DAYBREAKERS"'),
  song("fourgecr", "FØURGE CROWN", "xi"),
  song("cafe", "Café", "A"),
  song("ga", "ガ", "B"),
  song("ka", "カ", "C"),
]);
const tags = (q: string) => searchSongs(index, q).map((s) => s.tag);

describe("曲の検索", () => {
  it("曲名の前方一致を先に、短い曲名から並べる（大文字小文字・空白は区別しない）", () => {
    expect(tags("broken")).toEqual(["broken", "brokensw"]);
    expect(tags("BROKEN SW")).toEqual(["brokensw"]);
  });

  it("アーティストでも探せる", () => {
    expect(tags("dj taka")).toEqual(["broken", "27thsty"]);
    expect(tags("麒麟")).toEqual(["brokensw"]);
  });

  it("全角や少しの打ち間違いでも見つかる", () => {
    expect(tags("ＩＣＡＲＵＳ")).toEqual(["icarus"]);
    expect(tags("icaros")).toEqual(["icarus"]);
  });

  it("Ø や アクセントの付いた文字も、付いていない文字で探せる（かなの濁点は区別する）", () => {
    expect(tags("fourge")).toEqual(["fourgecr"]);
    expect(tags("FØURGE")).toEqual(["fourgecr"]);
    expect(tags("cafe")).toEqual(["cafe"]);
    expect(tags("ガ")).toEqual(["ga"]);
  });

  it("空なら何も返さない", () => {
    expect(tags("  ")).toEqual([]);
  });
});

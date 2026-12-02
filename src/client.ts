import type { Difficulty, TextageSong } from "./types";
import { textageError } from "./errors";
import { parseLevelTable, parseTitleTable, songPath } from "./titles";

/** textage の本来の場所（譜面の URL を作るときに使う） */
export const TEXTAGE_ORIGIN = "https://textage.cc/";

/** 曲一覧と、譜面ごとのレベルの表のパス（textage の中の） */
export const TITLE_TABLE_PATH = "score/titletbl.js";
export const LEVEL_TABLE_PATH = "score/actbl.js";

/** textage のファイルは Shift_JIS */
export const decodeSjis = (buf: ArrayBuffer): string => new TextDecoder("shift_jis").decode(buf);

export type TextageClientOptions = {
  /**
   * 取りに行く先の頭（末尾は /）。textage は CORS を許していないので、ブラウザからは同じオリジンの中継（"/textage/" など）を渡す。
   * サーバーや Node から直接読むなら TEXTAGE_ORIGIN
   */
  base: string;
  /** 既定は globalThis.fetch */
  fetch?: typeof fetch;
};

export type TextageClient = {
  /** 曲一覧（1 回だけ取り、失敗したら次の呼び出しで取り直す） */
  titles(): Promise<TextageSong[]>;
  /** 譜面ごとのレベル（tag → 難易度 → レベル。1 回だけ取る） */
  levels(): Promise<Map<string, Partial<Record<Difficulty, number>>>>;
  /** 1 曲の譜面ページの HTML（parseChart に渡す） */
  chartPage(song: TextageSong): Promise<string>;
};

/** 1 回だけ取り、失敗したら覚えずに次で取り直す */
function once<T>(load: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => {
    p ??= load();
    p.catch(() => (p = null));
    return p;
  };
}

/** textage からページを取る。取り方（中継・fetch）は呼ぶ側が決める */
export function createTextageClient({ base, fetch: f = globalThis.fetch.bind(globalThis) }: TextageClientOptions): TextageClient {
  const getSjis = async (p: string): Promise<string> => {
    const res = await f(base + p);
    if (!res.ok) throw textageError("fetch", res.status);
    return decodeSjis(await res.arrayBuffer());
  };
  return {
    titles: once(() => getSjis(TITLE_TABLE_PATH).then(parseTitleTable)),
    levels: once(() => getSjis(LEVEL_TABLE_PATH).then(parseLevelTable)),
    chartPage: (song) => getSjis(songPath(song)),
  };
}

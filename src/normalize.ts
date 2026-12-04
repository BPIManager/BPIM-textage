/** 分解しても基本の文字にならないラテン文字。Ø は O として探せるようにする */
const LATIN_FOLD: Record<string, string> = { ø: "o", æ: "ae", œ: "oe", ß: "ss", đ: "d", ł: "l", þ: "th" };

/** 全角英数→半角、記号・空白除去、小文字化、ラテン文字のアクセントを外す（é→e、Ø→o）。曲名 OCR・検索との照合用 */
export function normalizeTitle(input: string): string {
  return input
    .normalize("NFKD")
    // 外すのはラテン文字の結合記号だけ（かなの濁点 U+3099 は残す）
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[øæœßđłþ]/g, (c) => LATIN_FOLD[c]!)
    .replace(/[\s　"'’‘“”`.,:;!?·・\-_~〜~/\\()[\]{}<>*]/g, "");
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  // 曲の照合で何万回も呼ぶので、行の配列を使い回す
  if (row.length <= b.length) row = new Uint16Array(b.length * 2 + 1);
  for (let j = 0; j <= b.length; j++) row[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let diag = row[0]!;
    row[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const up = row[j]!;
      const sub = diag + (ca === b.charCodeAt(j - 1) ? 0 : 1);
      const ins = row[j - 1]! + 1;
      const del = up + 1;
      row[j] = sub < ins ? (sub < del ? sub : del) : ins < del ? ins : del;
      diag = up;
    }
  }
  return row[b.length]!;
}
let row = new Uint16Array(64);

/** 0〜1。1 が完全一致 */
export function titleSimilarity(a: string, b: string): number {
  return normalizedSimilarity(normalizeTitle(a), normalizeTitle(b));
}

/** titleSimilarity の、正規化済みの文字列どうし版（同じ文字列を何度も比べるときに、正規化をやり直さない） */
export function normalizedSimilarity(na: string, nb: string): number {
  const max = Math.max(na.length, nb.length);
  if (max === 0) return 0;
  return 1 - editDistance(na, nb) / max;
}

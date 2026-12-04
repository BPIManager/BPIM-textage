/** textage の曲一覧で使われている名前付きの文字参照。知らない名前はそのまま残す */
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  hearts: "♥", sup2: "²", iexcl: "¡",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", euml: "ë", Euml: "Ë",
  eacute: "é", Eacute: "É", ecirc: "ê", atilde: "ã", aelig: "æ", AElig: "Æ", oslash: "ø", Oslash: "Ø",
};

/** HTML の文字参照（&Oslash; &#9825; &#x16A; など）を文字に戻す */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (all, ref: string) => {
    if (ref[0] !== "#") return NAMED[ref] ?? all;
    const code = ref[1] === "x" || ref[1] === "X" ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
}

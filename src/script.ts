import { decodeEntities } from "./entities";
import { textageError } from "./errors";
/**
 * textage の譜面ページに埋め込まれたスクリプトを、実行せずに読む。
 * if / else の分岐を追いながら、代入（sp[1]="..." など）だけを拾う
 */

/** CN（チャージノート）の 1 つ: [レーン（2 本なら 2 桁）, 始点の位置, 長さ, 始点・終点のどちらを数えるか（ビット 1 = 始点、2 = 終点）] */
export type ChargeNote = [number, number, number, number];

export type PageEnv = {
  sp: Map<number, string>;
  ln: Map<number, string>;
  /** 小節 → その小節で始まる CN（1P 側） */
  cn: Map<number, ChargeNote[]>;
  /** 小節 → BPM の変わり目（"BBBpp": 先頭 3 文字が BPM、残りが小節内の位置） */
  tc: Map<number, string[]>;
  vars: Map<string, string | number>;
  gap: number;
};

const NUM_TOKEN = /\s*(\d+(?:\.\d+)?|[-+*/()]|[A-Za-z_]\w*)\s*/y;

/**
 * CN の数を読む。「56+8」「64+32/3」「2*XT-2」（XT はページで決めた値）のような四則演算で書かれることがある。
 * それ以外の式は NaN、空なら 0
 */
function evalNumber(expr: string, vars: PageEnv["vars"], depth = 0): number {
  if (!expr.trim()) return 0;
  const tokens: string[] = [];
  NUM_TOKEN.lastIndex = 0;
  while (NUM_TOKEN.lastIndex < expr.length) {
    const m = NUM_TOKEN.exec(expr);
    if (!m) return NaN;
    tokens.push(m[1]!);
  }
  let i = 0;
  const add = (): number => {
    let v = mul();
    while (tokens[i] === "+" || tokens[i] === "-") v = tokens[i++] === "+" ? v + mul() : v - mul();
    return v;
  };
  const mul = (): number => {
    let v = unary();
    while (tokens[i] === "*" || tokens[i] === "/") v = tokens[i++] === "*" ? v * unary() : v / unary();
    return v;
  };
  const unary = (): number => {
    if (tokens[i] !== "-") return primary();
    i++;
    return -unary();
  };
  const primary = (): number => {
    const t = tokens[i++];
    if (t === undefined) return NaN;
    if (t === "(") {
      const v = add();
      return tokens[i++] === ")" ? v : NaN;
    }
    if (/^\d/.test(t)) return Number(t);
    const ref = vars.get(t);
    // 自分自身を指す変数で止まらなくならないよう、たどる深さを限る
    return ref === undefined || depth > 4 ? NaN : evalNumber(String(ref), vars, depth + 1);
  };
  const v = add();
  return i === tokens.length ? v : NaN;
}

/** 文字列の外にある { } ; で区切って、文の列にする */
function statements(body: string): string[] {
  const tokens = body.match(/"(?:[^"\\]|\\.)*"|[{};]|[^{};"]+/g) ?? [];
  const out: string[] = [];
  let cur = "";
  for (const t of tokens) {
    if (t === "{" || t === "}" || t === ";") {
      if (cur.trim()) out.push(cur.trim());
      out.push(t);
      cur = "";
    } else cur += t;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** ページの文字列の \" と、HTML の文字参照（&amp; &#9825; など）を戻す */
function unescape(s: string): string {
  return decodeEntities(s.replace(/\\(.)/g, "$1"));
}

/** 配列の中身を、文字列の外のカンマで分ける（空の要素も残す） */
function splitTop(body: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inStr = false;
  for (const ch of body) {
    if (ch === '"') inStr = !inStr;
    if (ch === "," && !inStr) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

/**
 * ページの URL の ?以降（s = location.search）のうち、条件に出てくる文字。
 * 6 文字目（charAt(5)）は表示の段組みで、"0" 以外なら長い小節を分けずに本当の長さで書く（R5 の ANOTHER の 11 小節目など）
 */
const SEARCH: Record<number, string> = { 5: "1" };

const COND_TOKEN = /\s*(&&|\|\||!=|==|[()!]|"[^"]*"|s\.charAt\(\s*\d+\s*\)|[A-Za-z_]\w*)/y;

function tokenizeCond(expr: string): string[] | null {
  const out: string[] = [];
  COND_TOKEN.lastIndex = 0;
  while (COND_TOKEN.lastIndex < expr.length) {
    if (!expr.slice(COND_TOKEN.lastIndex).trim()) break;
    const m = COND_TOKEN.exec(expr);
    if (!m) return null;
    out.push(m[1]!);
  }
  return out;
}

/** フラグ・!・&&・||・括弧と、s.charAt(N) と文字列の比較だけの条件を評価する。それ以外の書き方なら null */
function evalExpr(tokens: string[], flags: Set<string>): boolean | null {
  let i = 0;
  const or = (): boolean | null => {
    let v = and();
    while (v !== null && tokens[i] === "||") {
      i++;
      const r = and();
      v = r === null ? null : v || r;
    }
    return v;
  };
  const and = (): boolean | null => {
    let v = unary();
    while (v !== null && tokens[i] === "&&") {
      i++;
      const r = unary();
      v = r === null ? null : v && r;
    }
    return v;
  };
  const unary = (): boolean | null => {
    if (tokens[i] === "!") {
      i++;
      const v = unary();
      return v === null ? null : !v;
    }
    return primary();
  };
  const primary = (): boolean | null => {
    const t = tokens[i++];
    if (t === undefined) return null;
    if (t === "(") {
      const v = or();
      return tokens[i++] === ")" ? v : null;
    }
    const at = t.match(/^s\.charAt\(\s*(\d+)\s*\)$/);
    if (at) {
      const op = tokens[i++];
      const lit = tokens[i++];
      const ch = SEARCH[Number(at[1])];
      if ((op !== "==" && op !== "!=") || !lit?.startsWith('"') || ch === undefined) return null;
      return (ch === lit.slice(1, -1)) === (op === "==");
    }
    return /^[A-Za-z_]\w*$/.test(t) ? flags.has(t) : null;
  };
  const v = or();
  return i === tokens.length ? v : null;
}

function evalCond(expr: string, flags: Set<string>): boolean {
  const tokens = tokenizeCond(expr.trim());
  // 譜面の選び分け以外の条件（表示用のスクリプトなど）は、通らないものとして扱う
  return (tokens && evalExpr(tokens, flags)) ?? false;
}

/**
 * if 文を [else か, 条件, 後ろに続く文] に分ける。if(k)measure=75 のように波括弧なしで文が続くことがあるので、
 * 条件の終わりは括弧の対応を数えて決める
 */
function splitIf(s: string): { isElse: boolean; cond: string; body: string } | null {
  const head = s.match(/^(else\s*)?if\s*\(/);
  if (!head) return null;
  let depth = 1;
  let i = head[0].length;
  for (; i < s.length && depth > 0; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth--;
  }
  if (depth !== 0) return null;
  return { isElse: !!head[1], cond: s.slice(head[0].length, i - 1), body: s.slice(i).trim() };
}

/** 値の選び分け（measure=(a)?81:82）を、フラグで選んだほうの値の代入にする */
function resolveTernary(s: string, flags: Set<string>): string {
  const m = s.match(/^([\w[\]\s]+?)\s*=\s*\(?\s*(!?\s*[A-Za-z_]\w*)\s*\)?\s*\?\s*("[^"]*"|[^:"]+?)\s*:\s*([\s\S]+)$/);
  if (!m) return s;
  return `${m[1]!.trim()}=${evalCond(m[2]!, flags) ? m[3]!.trim() : m[4]!.trim()}`;
}

function assign(s: string, env: PageEnv) {
  if (s === "gap--") {
    env.gap -= 1;
    return;
  }
  // まとめての代入（c1[80]=c1[82]=[[…]]）は、右端の値をそれぞれに入れる
  const chain = s.match(/^((?:\w+\[\s*\d+\s*\]\s*=\s*){2,})([\s\S]+)$/);
  if (chain) {
    const value = chain[2]!;
    for (const target of chain[1]!.match(/\w+\[\s*\d+\s*\]/g) ?? []) assign(`${target}=${value}`, env);
    return;
  }
  // BPM の変わり目: tc[3]=["14264","11296"]
  const tc = s.match(/^tc\[\s*(\d+)\s*\]\s*=\s*\[([\s\S]*)\]$/);
  if (tc) {
    env.tc.set(Number(tc[1]), [...tc[2]!.matchAll(/"([^"]*)"/g)].map((m) => m[1]!));
    return;
  }
  // CN の定義を空にする（難易度ごとに作り直すとき）。2P 側（c2）は使わない
  if (/^c1\s*=\s*\[\s*\]$/.test(s)) {
    env.cn.clear();
    return;
  }
  // CN: c1[63]=[[0,96,32],…]（長さ・フラグは省略されることがある。既定は 30 と 3）。c1[37]=c1[35] のような参照もある
  const cnRef = s.match(/^c1\[\s*(\d+)\s*\]\s*=\s*c1\[\s*(\d+)\s*\]$/);
  if (cnRef) {
    const src = env.cn.get(Number(cnRef[2]));
    if (src) env.cn.set(Number(cnRef[1]), src);
    return;
  }
  const cn = s.match(/^c1\[\s*(\d+)\s*\]\s*=\s*\[([\s\S]*)\]$/);
  if (cn) {
    const list = [...cn[2]!.matchAll(/\[([^\]]*)\]/g)].map((m) => {
      const v = m[1]!.split(",").map((x) => evalNumber(x, env.vars));
      const length = Number.isFinite(v[2]) ? v[2]! : 30;
      // 割り切れない位置は、通常のノーツ（decodeMeasure）と同じく切り捨てる
      const pos = Math.floor(v[1] ?? 0);
      return [v[0] ?? 0, pos, Math.floor((v[1] ?? 0) + length) - pos, Number.isFinite(v[3]) ? v[3]! : 3] as ChargeNote;
    });
    env.cn.set(Number(cn[1]), list);
    return;
  }
  // 添字に空白が入ることがある（sp[ 2]="…"）
  const arr = s.match(/^(\w+)\[\s*(\d+)\s*\]\s*=\s*([\s\S]*)$/);
  if (arr) {
    const [, name, idx, val] = arr;
    const target = name === "sp" ? env.sp : name === "ln" ? env.ln : null;
    if (!target) return;
    const ref = val!.trim().match(/^(\w+)\[\s*(\d+)\s*\]$/);
    if (ref) {
      const src = ref[1] === "sp" ? env.sp : ref[1] === "ln" ? env.ln : null;
      const v = src?.get(Number(ref[2]));
      if (v !== undefined) target.set(Number(idx), v);
    } else target.set(Number(idx), val!.trim().replace(/^"|"$/g, ""));
    return;
  }
  // sp=[,"…",sp[1],…] のような配列のまとめての代入（先頭は 0 小節目。空の要素は譜面なし）
  const all = s.match(/^(sp|ln)\s*=\s*\[([\s\S]*)\]$/);
  if (all) {
    const target = all[1] === "sp" ? env.sp : env.ln;
    const prev = new Map(target);
    const next = new Map<number, string>();
    splitTop(all[2]!).forEach((raw, i) => {
      const item = raw.trim();
      if (!item) return;
      const ref = item.match(/^(sp|ln)\[\s*(\d+)\s*\]$/);
      const val = ref ? (ref[1] === all[1] ? prev : ref[1] === "sp" ? env.sp : env.ln).get(Number(ref[2])) : item.replace(/^"|"$/g, "");
      if (val !== undefined) next.set(i, val);
    });
    target.clear();
    for (const [k, val] of next) target.set(k, val);
    return;
  }
  const v = s.match(/^(\w+)\s*=\s*([\s\S]*)$/);
  if (v) {
    const raw = v[2]!.trim();
    env.vars.set(v[1]!, /^-?\d+$/.test(raw) ? Number(raw) : unescape(raw.replace(/^"|"$/g, "")));
  }
}

/** 終わりが変数の for 文を、読んでいる途中で開くための文（その時点の変数の値で回す） */
const LOOP = /^@loop (\d+) (<=?) ([A-Za-z_]\w*) (\d+) (\w+) ([\s\S]+)$/;

/**
 * 小節長などをまとめて入れる for 文（for(i=51;i<=74;i++)ln[i]=288; や、1 つおきの i+=2）を、1 つずつの代入に開く。
 * 文の区切りの ; が括弧の中にあって、そのままでは文に分けられないため。
 * 終わりが変数（i<=measure）のものは、その変数が決まってから開けるよう @loop の文にしておく
 */
function expandLoops(body: string): string {
  const loop = /for\s*\(\s*(\w+)\s*=\s*(\d+)\s*;\s*\1\s*(<=?)\s*(\d+|[A-Za-z_]\w*)\s*;\s*\1\s*(?:\+\+|\+=\s*(\d+))\s*\)\s*(\w+)\[\s*\1\s*\]\s*=\s*([^;{}]+);/g;
  return body.replace(loop, (_all, _v: string, from: string, op: string, to: string, step: string | undefined, name: string, val: string) => {
    const by = Number(step ?? 1) || 1;
    if (!/^\d+$/.test(to)) return `@loop ${from} ${op} ${to} ${by} ${name} ${val.trim()};`;
    return assignments(Number(from), op, Number(to), by, name, val.trim());
  });
}

function assignments(from: number, op: string, to: number, step: number, name: string, val: string): string {
  const last = op === "<=" ? to : to - 1;
  const out: string[] = [];
  for (let i = from; i <= last; i += step) out.push(`${name}[${i}]=${val};`);
  return out.join("");
}

/** 1 つの文を読む。値の選び分けを解き、終わりが変数の for 文はその時点の値で開いてから代入する */
function execute(s: string, env: PageEnv, flags: Set<string>) {
  const loop = s.match(LOOP);
  if (loop) {
    const [, from, op, to, step, name, val] = loop;
    const bound = Number(env.vars.get(to!));
    if (!Number.isFinite(bound)) return;
    for (const one of statements(assignments(Number(from), op!, bound, Number(step), name!, val!))) if (one !== ";") assign(one, env);
    return;
  }
  assign(resolveTernary(s, flags), env);
}

/** ページの譜面スクリプトを、指定したフラグ（k = SP、a = ANOTHER など）が真の分岐だけ通して読む */
export function runPage(html: string, flags: Set<string>): PageEnv {
  const m = html.match(/<script type="text\/javascript"><!--([\s\S]*?)\/\/-->/);
  if (!m) throw textageError("chartScriptMissing");
  const env: PageEnv = { sp: new Map(), ln: new Map(), cn: new Map(), tc: new Map(), vars: new Map(), gap: 1 };
  // ブロックごとに [実行するか, if/else の連鎖でどれかが真になったか]
  const stack: [boolean, boolean][] = [[true, true]];
  let pending: [boolean, boolean] | null = null;
  let chainTaken = true;
  for (const s of statements(expandLoops(m[1]!))) {
    // 譜面の定義のあとは、表示のためのスクリプト（hd() から始まる）なので読まない。
    // 難易度ごとに別の曲になっているページ（crew など）では、分岐ごとに hd() がある
    if (/^hd\s*\(/.test(s) && stack[stack.length - 1]![0]) break;
    if (s === "{") {
      const active = stack[stack.length - 1]![0];
      stack.push(pending ? [active && pending[0], pending[1]] : [active, true]);
      pending = null;
    } else if (s === "}") chainTaken = stack.pop()![1];
    else if (s === ";") continue;
    else {
      const active = stack[stack.length - 1]![0];
      const cond = splitIf(s);
      if (cond) {
        const c = evalCond(cond.cond, flags);
        const run: boolean = cond.isElse ? c && !chainTaken : c;
        const taken: boolean = cond.isElse ? c || chainTaken : c;
        // 波括弧なしで文が続く（if(k)measure=75）ときは、その 1 文だけが分岐の中身
        if (cond.body) {
          if (active && run) execute(cond.body, env, flags);
          chainTaken = taken;
        } else pending = [run, taken];
      } else if (s === "else") pending = [!chainTaken, true];
      else if (/^else\s/.test(s)) {
        if (active && !chainTaken) execute(s.slice(4).trim(), env, flags);
        chainTaken = true;
      } else if (active) execute(s, env, flags);
    }
  }
  return env;
}

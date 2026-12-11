import { describe, expect, it } from "vitest";
import { decodeSharp } from "../src/sharp";
import { parseChart } from "../src";

/** textage のページの書き方を、小さな作り物で確かめる */
const page = (body: string) => `<html><body><script type="text/javascript"><!--
${body}
hd();w("<table>");
for(x=2;x<=measure;x+=4){if(x==70)b(74);}
//--></script></body></html>`;

describe("圧縮形式（#）", () => {
  it("O は 1 文字で 2 か所の鍵盤番号を詰める（4/4 の小節で 8 区切り）", () => {
    // "J" = 9 = 鍵盤 1 と 1 → 位置 0 と 16 に鍵盤 1。"A" は 0（なし）
    expect(decodeSharp("#OJAAA", 384)).toEqual([
      [0, 1],
      [16, 1],
    ]);
  });
  it("- のあとは皿（1 文字 6 か所、上位ビットから）、_ のあとは皿の位置の一覧", () => {
    // "g" = 32 = 先頭のビットだけ → 位置 0、"I" = 8 → 3 か所目（48 × 2 = 96 → 32）
    expect(decodeSharp("#-OgA", 384)).toEqual([[0, 0]]);
    expect(decodeSharp("#-OIA", 384)).toEqual([[32, 0]]);
    expect(decodeSharp("#_AA", 384)).toEqual([[0, 0]]);
  });
});

describe("ページの書き方", () => {
  it("難易度ごとの分岐の中に、それぞれ表示のスクリプト（hd()）がある", () => {
    const html = page(`measure=1;gap--;
if(l){title="L";bpm="150";sp=[,"02"];hd();for(x=1;x<measure;x+=4){if(x==9){b(x);}else b(x,x+3);}ft();
}else if(a){if(k){title="A";bpm="155";sp=[,"0204"];hd();w("<tr>");}else{sp=[,"80"];hd();}
}else{title="H";bpm="152";sp=[,"01"];hd();}`);
    expect(parseChart(html, "ANOTHER")).toMatchObject({ title: "A", bpm: "155" });
    expect(parseChart(html, "ANOTHER").notes.map((n) => n.lane)).toEqual([1, 2]);
    expect(parseChart(html, "NORMAL").title).toBe("L");
    expect(parseChart(html, "HYPER").title).toBe("H");
  });
  it("CN の位置・長さの四則演算と、ページで決めた値（XT=16/3）", () => {
    const html = page(`title="T";bpm="120";measure=1;gap--;XT=16/3;
if(k){notes=6;c1[1]=[[7,64+32/3,10],[5,2*(XT+1),3*XT-2],[3,-8+16*XT]];}`);
    expect(parseChart(html, "HYPER").notes.map((n) => [n.lane, n.pos])).toEqual([
      [5, 12],
      [5, 25],
      [7, 74],
      [3, 77],
      [7, 83],
      [3, 106],
    ]);
  });
  it("CN（始点と終点で 2 ノーツ）、c1 の参照、c1=[] で空にする、まとめての代入", () => {
    const html = page(`title="T";bpm="120";measure=3;gap--;
if(k){notes=4;
c1[1]=[[1,0,64]];
c1[2]=c1[3]=[[2,0,64]];
if(a){notes=4;c1=[];
c1[1]=[[3,0,64]];
c1[2]=c1[1];
}
}`);
    expect(parseChart(html, "HYPER").notes.map((n) => [n.measure, n.lane])).toEqual([
      [1, 1],
      [1, 1],
      [2, 2],
      [2, 2],
      [3, 2],
      [3, 2],
    ]);
    expect(parseChart(html, "ANOTHER").notes.map((n) => [n.measure, n.lane])).toEqual([
      [1, 3],
      [1, 3],
      [2, 3],
      [2, 3],
    ]);
  });

  it("CN を始点から終点までの holds にまとめる（小節をまたぐもの・2 本同時・皿・MSS・HCN）", () => {
    const html = page(`title="T";bpm="120";measure=3;gap--;hcn=1;
if(k){notes=10;
c1[1]=[[3,64,64,1],[0,0,32],[15,0,16]];
c1[2]=[[3,0,128,0],[0,0,8+8,7],[0,16,56+8,7]];
c1[3]=[[3,0,32,2]];
}`);
    const chart = parseChart(html, "ANOTHER");
    const at = (i: number | null) => chart.notes.find((n) => n.index === i);
    const holds = chart.holds.map((h) => [h.kind, h.lane, h.start.measure, h.start.pos, h.end.measure, h.end.pos, h.hell, at(h.head)?.pos, at(h.tail)?.pos]);
    expect(holds).toEqual([
      ["bss", 0, 1, 0, 1, 31, true, 0, 31],
      ["cn", 1, 1, 0, 1, 15, true, 0, 15],
      ["cn", 5, 1, 0, 1, 15, true, 0, 15],
      ["cn", 3, 1, 64, 3, 31, true, 64, 31],
      ["mss", 0, 2, 0, 2, 15, true, 0, 15],
      ["mss", 0, 2, 16, 2, 79, true, 16, 79],
    ]);
    // 始点・終点はどれも notes に 1 ノーツずつ入る（56+8 は 64 として読む）
    expect(chart.notes).toHaveLength(12);
  });

  it("LNDEF と for 文の小節長、BPM の変わり目（tc）", () => {
    const html = page(`title="T";bpm="120〜240";measure=3;LNDEF=288;gap--;
for(i=2;i<=3;i++)ln[i]=384;
tc[2]=["2400"];
if(k){notes=3;
sp[1]="01";sp[2]="01";sp[3]="01";
}`);
    const c = parseChart(html, "HYPER");
    // 0 小節目は 3/4（96）、1 小節目も 3/4、2・3 小節目は 4/4（128）
    expect([c.measureLens[0], c.measureLens[1], c.measureLens[2], c.measureLens[3]]).toEqual([96, 96, 128, 128]);
    // 120 BPM の 1 拍 = 500ms。1 小節目の頭 = 3 拍 = 1500ms、2 小節目の頭 = 3000ms、そこから 240 BPM で 4 拍 = 1000ms
    expect(c.notes.map((n) => Math.round(n.ms))).toEqual([1500, 3000, 4000]);
  });

  it("1 つおきの for 文（i+=2）は、その間隔で代入する", () => {
    // GOBBLE（gobblecp）: for(i=2;i<61;i+=2)ln[i]=288;
    const html = page(`title="T";bpm="120";measure=5;gap--;
for(i=2;i<5;i+=2)ln[i]=288;for(i=1;i<=measure;i+=3)ln[i]=192;
if(k){notes=1;sp[5]="01";}`);
    const c = parseChart(html, "HYPER");
    expect([1, 2, 3, 4, 5].map((m) => c.measureLens[m])).toEqual([64, 96, 128, 64, 128]);
  });

  it("終わりが変数の for 文（i<=measure）は、その時点の変数の値で回す", () => {
    const html = page(`title="T";bpm="120";measure=3;for(i=2;i<=measure;i++)ln[i]=288;gap--;
if(k){notes=1;sp[3]="01";}`);
    const c = parseChart(html, "HYPER");
    expect([c.measureLens[1], c.measureLens[2], c.measureLens[3]]).toEqual([128, 96, 96]);
  });

  it("値の選び分け（measure=(a)?2:3）と、波括弧なしの if / else", () => {
    const html = page(`title="T";bpm="120";measure=(a)?2:3;gap--;
if(kuro){if(k)measure=1; else measure=3;}
else{if(!a)ln[2]=192;}
if(k){notes=3;sp[1]="01";sp[2]="01";sp[3]="01";}`);
    const measuresRead = (d: "HYPER" | "ANOTHER" | "LEGGENDARIA") => parseChart(html, d).notes.map((n) => n.measure);
    expect(measuresRead("HYPER")).toEqual([1, 2, 3]);
    expect(measuresRead("ANOTHER")).toEqual([1, 2]);
    expect(measuresRead("LEGGENDARIA")).toEqual([1]);
    // else の中の波括弧なしの if は、a が偽（HYPER）のときだけ通る
    expect(parseChart(html, "HYPER").measureLens[2]).toBe(64);
    expect(parseChart(html, "ANOTHER").measureLens[2]).toBe(128);
  });

  it("&&・||・括弧の条件と、表示の段組み s.charAt(5) は長い小節を分けない側で読む", () => {
    // R5 の ANOTHER: if(a&&s.charAt(5)!="0")ln[11]=2880; で 11 小節目が 5 倍の長さになる
    const html = page(`title="T";bpm="120";measure=2;gap--;
if(a&&s.charAt(5)!="0")ln[1]=1920;
if((kuro||!a)&&s.charAt(5)=="0")ln[2]=192;
if(a&&s.charAt(2)=="A")ln[2]=768;
if(k){notes=1;sp[1]="#P1";sp[2]="01";}`);
    const a = parseChart(html, "ANOTHER");
    expect(a.measureLens[1]).toBe(640);
    expect(a.notes.filter((n) => n.measure === 1)).toHaveLength(40);
    // charAt(5) は "0" ではないので ln[2]=192 は通らない。charAt(2) のような分からない条件も通らない
    expect(parseChart(html, "HYPER").measureLens[2]).toBe(128);
    expect(a.measureLens[2]).toBe(128);
    expect(parseChart(html, "HYPER").measureLens[1]).toBe(128);
  });
});

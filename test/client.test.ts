import { describe, expect, it, vi } from "vitest";
import { createTextageClient, TextageError } from "../src";

/** 「曲」を Shift_JIS にしたバイト列 */
const SJIS_KYOKU = new Uint8Array([0x8b, 0xc8]);

const ok = (body: Uint8Array | string) => new Response(typeof body === "string" ? body : body.slice().buffer, { status: 200 });

describe("createTextageClient", () => {
  it("渡した頭に textage のパスを付けて取り、Shift_JIS で読む", async () => {
    const f = vi.fn(async (_url: string) => ok(SJIS_KYOKU));
    const client = createTextageClient({ base: "/textage/", fetch: f as unknown as typeof fetch });
    const html = await client.chartPage({ tag: "icarus", version: 18, genre: "", artist: "", title: "", subtitle: "" });
    expect(f).toHaveBeenCalledWith("/textage/score/18/icarus.html");
    expect(html).toBe("曲");
  });

  it("曲一覧は 1 回だけ取る。失敗したら次で取り直す", async () => {
    let calls = 0;
    const f = vi.fn(async () => {
      calls++;
      return calls === 1 ? new Response("", { status: 503 }) : ok("");
    });
    const client = createTextageClient({ base: "/t/", fetch: f as unknown as typeof fetch });
    const err = await client.titles().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(TextageError);
    expect(err).toMatchObject({ code: "fetch", detail: "503" });
    await client.titles();
    await client.titles();
    expect(f).toHaveBeenCalledTimes(2);
  });
});

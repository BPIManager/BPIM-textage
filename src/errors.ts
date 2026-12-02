/**
 * 読めなかった理由。
 * - fetch: ページを取れなかった（detail は HTTP のステータス）
 * - chartScriptMissing: 譜面のスクリプトがページにない
 * - chartSymbol: 圧縮形式（#）に知らない記号がある（detail はその文字）
 */
export type TextageErrorCode = "fetch" | "chartScriptMissing" | "chartSymbol";

export class TextageError extends Error {
  readonly code: TextageErrorCode;
  readonly detail: string | null;

  constructor(code: TextageErrorCode, detail?: string | number) {
    super(detail === undefined ? `textage: ${code}` : `textage: ${code} (${detail})`);
    this.name = "TextageError";
    this.code = code;
    this.detail = detail === undefined ? null : String(detail);
  }
}

export const textageError = (code: TextageErrorCode, detail?: string | number): TextageError => new TextageError(code, detail);

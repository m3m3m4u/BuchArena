import { renderToString } from "katex";
import { MAX_FORMULA_LENGTH } from "./domain/latex";

export type FormulaErrorMessages = {
  empty: string;
  tooLong: string;
  invalid: string;
};

const defaultMessages: FormulaErrorMessages = {
  empty: "Bitte gib eine LaTeX-Formel ein.",
  tooLong: `Die Formel darf höchstens ${MAX_FORMULA_LENGTH} Zeichen enthalten.`,
  invalid: "Die LaTeX-Formel ist ungültig oder enthält einen nicht unterstützten Befehl.",
};

export function renderFormula(
  latex: string,
  display = false,
  messages: FormulaErrorMessages = defaultMessages,
): { html: string; error: null } | { html: null; error: string } {
  if (!latex.trim()) return { html: null, error: messages.empty };
  if (latex.length > MAX_FORMULA_LENGTH) return { html: null, error: messages.tooLong };
  try {
    return {
      html: renderToString(latex, {
        displayMode: display,
        output: "htmlAndMathml",
        throwOnError: true,
        trust: false,
        strict: "error",
        maxExpand: 1000,
        maxSize: 20,
        macros: {},
      }),
      error: null,
    };
  } catch {
    return { html: null, error: messages.invalid };
  }
}

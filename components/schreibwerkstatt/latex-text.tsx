import { Fragment, type ReactNode } from "react";
import { splitLatex } from "@/lib/schreibwerkstatt/domain/latex";
import { renderFormula } from "@/lib/schreibwerkstatt/latex";

export function MathFormula({ latex, display = false, source = latex }: { latex: string; display?: boolean; source?: string }) {
  const result = renderFormula(latex, display);
  if (result.error !== null) return <span className="math-source" title={result.error}>{source}</span>;
  // HTML is produced exclusively by KaTeX with untrusted commands disabled.
  return <span className={`math-formula${display ? " math-display" : ""}`} data-latex={latex} dangerouslySetInnerHTML={{ __html: result.html }} />;
}

export function LatexText({ children, renderText = text => text }: { children?: string | null; renderText?: (text: string) => ReactNode }) {
  return splitLatex(children ?? "").map((part, index) => <Fragment key={index}>{part.type === "text" ? renderText(part.text) : <MathFormula latex={part.latex} display={part.display} source={part.source} />}</Fragment>);
}

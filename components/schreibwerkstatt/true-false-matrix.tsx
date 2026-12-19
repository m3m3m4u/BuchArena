"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import type { DraftQuestion } from "@/lib/schreibwerkstatt/domain/quiz";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { AutoTextarea } from "./auto-textarea";
import { LatexText } from "./latex-text";
import { Icon } from "./icon";

export type TrueFalseStatementItem = { id: string; text: string };

export function TrueFalseMatrix({ statements, value, onSelect, disabled = false, labels: t, renderStatement, rowStates }: {
  statements: TrueFalseStatementItem[];
  value: Record<string, "true" | "false">;
  onSelect: (statementId: string, choice: "true" | "false") => void;
  disabled?: boolean;
  labels: Dictionary["workshop"]["quiz"]["formats"];
  renderStatement?: (statement: TrueFalseStatementItem, index: number) => ReactNode;
  rowStates?: Record<string, "correct" | "incorrect">;
}) {
  const editable = Boolean(renderStatement);
  const groupId = useId();
  return <div className="category-matrix-scroll" role="region" aria-label={t.trueFalseMatrixTitle} tabIndex={0}>
    <table className={`category-matrix true-false-matrix${editable ? " is-editable" : ""}`}>
      <caption className="sr-only">{t.trueFalseMatrixTitle}</caption>
      <thead><tr><th scope="col">{t.matrixStatement}</th><th scope="col">{t.trueLabel}</th><th scope="col">{t.falseLabel}</th></tr></thead>
      <tbody>{statements.map((statement, index) => {
        const statementLabel = statement.text.trim() || t.statement.replace("{number}", String(index + 1));
        const rowState = rowStates?.[statement.id];
        return <tr key={statement.id} className={rowState ? `is-${rowState}` : undefined}>
          <th scope="row">{renderStatement ? renderStatement(statement, index) : <span className="category-matrix-term-label"><span><LatexText>{statement.text}</LatexText></span>{rowState && <span className="quiz-part-mark" aria-hidden="true">{rowState === "correct" ? "✓" : "✕"}</span>}</span>}</th>
          {([["true", t.trueLabel], ["false", t.falseLabel]] as const).map(([choice, choiceLabel]) => <td key={choice}><label className="category-matrix-check">
            <input type="radio" name={`${groupId}-${statement.id}`} checked={value[statement.id] === choice} disabled={disabled}
              aria-label={`${statementLabel}: ${choiceLabel}`}
              onChange={() => onSelect(statement.id, choice)} />
            <span className="category-matrix-mark" aria-hidden="true">×</span>
          </label></td>)}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

export function TrueFalseQuestionEditor({ question, update, labels: t }: {
  question: Extract<DraftQuestion, { type: "trueFalse" }>;
  update: (question: DraftQuestion) => void;
  labels: Dictionary["workshop"]["quiz"]["formats"];
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  function focusStatement(id: string) {
    wrapRef.current?.querySelector<HTMLTextAreaElement>(`textarea[data-statement-id="${id}"]`)?.focus();
  }
  useEffect(() => {
    if (!pendingFocus.current) return;
    focusStatement(pendingFocus.current);
    pendingFocus.current = null;
  }, [question.statements.length]);
  function addStatement() {
    if (question.statements.length >= 20) return;
    const id = randomId();
    pendingFocus.current = id;
    update({ ...question, statements: [...question.statements, { id, text: "", answer: null }] });
  }
  const value = Object.fromEntries(
    question.statements.flatMap((statement): [string, "true" | "false"][] =>
      typeof statement.answer === "boolean" ? [[statement.id, statement.answer ? "true" : "false"]] : [],
    ),
  );
  return <div ref={wrapRef} className="extended-question-editor category-question-editor true-false-editor">
    <TrueFalseMatrix
      statements={question.statements}
      value={value}
      labels={t}
      onSelect={(statementId, choice) => update({
        ...question,
        statements: question.statements.map((statement) => statement.id === statementId ? { ...statement, answer: choice === "true" } : statement),
      })}
      renderStatement={(statement, index) => {
        const statementName = t.statement.replace("{number}", String(index + 1));
        const removeName = t.removeStatement.replace("{number}", String(index + 1));
        return <div className="category-matrix-edit true-false-statement-edit">
          <AutoTextarea
            data-statement-id={statement.id}
            value={statement.text}
            aria-label={statementName}
            maxLength={1000}
            placeholder={statementName}
            onChange={(event) => update({
              ...question,
              statements: question.statements.map((entry) => entry.id === statement.id ? { ...entry, text: event.target.value } : entry),
            })}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey) return;
              event.preventDefault();
              const next = question.statements[index + 1]?.id;
              if (next) focusStatement(next);
              else addStatement();
            }}
          />
          <button
            type="button"
            className="quiz-remove-item"
            disabled={question.statements.length <= 2}
            aria-label={removeName}
            title={removeName}
            onClick={() => update({ ...question, statements: question.statements.filter((entry) => entry.id !== statement.id) })}
          ><Icon name="close" /></button>
        </div>;
      }}
    />
    <div className="category-matrix-actions">
      <button type="button" className="text-button" disabled={question.statements.length >= 20} onClick={addStatement}>{t.addStatement}</button>
      <span className="small-label">{t.trueFalseStatementsCount.replace("{count}", String(question.statements.length))}</span>
    </div>
  </div>;
}

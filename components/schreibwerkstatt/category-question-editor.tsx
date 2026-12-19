"use client";

import { useRef } from "react";
import type { DraftQuestion } from "@/lib/schreibwerkstatt/domain/quiz";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { randomId } from "@/lib/schreibwerkstatt/random-id";
import { CategoryMatrix } from "./category-matrix";
import { Icon } from "./icon";

type Question = Extract<DraftQuestion, { type: "categorize" }>;
type Labels = Dictionary["workshop"]["quiz"]["formats"];

export function CategoryQuestionEditor({ question, update, labels: t }: { question: Question; update: (question: Question) => void; labels: Labels }) {
  const refs = useRef(new Map<string, HTMLInputElement>());
  const focusId = useRef<string | null>(null);

  const bindInput = (id: string) => (element: HTMLInputElement | null) => {
    if (element) {
      refs.current.set(id, element);
      if (focusId.current === id) {
        focusId.current = null;
        element.focus();
      }
    } else {
      refs.current.delete(id);
    }
  };

  const addTerm = () => {
    if (question.items.length >= 20) return;
    const id = randomId();
    focusId.current = id;
    update({ ...question, items: [...question.items, { id, text: "", categoryIds: [] }] });
  };

  const addCategory = () => {
    if (question.categories.length >= 9) return;
    const id = randomId();
    focusId.current = id;
    update({ ...question, categories: [...question.categories, { id, text: "" }] });
  };

  return <div className="extended-question-editor category-question-editor">
    <CategoryMatrix
      categories={question.categories}
      items={question.items}
      value={Object.fromEntries(question.items.map(item => [item.id, item.categoryIds]))}
      labels={t}
      onToggle={(itemId, categoryId, checked) => update({
        ...question,
        items: question.items.map(item => item.id === itemId
          ? { ...item, categoryIds: checked ? [...item.categoryIds, categoryId] : item.categoryIds.filter(id => id !== categoryId) }
          : item),
      })}
      renderCategory={(category, index) => {
        const categoryName = t.category.replace("{number}", String(index + 1));
        const removeCategoryName = t.removeCategory.replace("{number}", String(index + 1));
        return <div className="category-matrix-edit">
          <input
            ref={bindInput(category.id)}
            value={category.text}
            aria-label={categoryName}
            maxLength={1000}
            placeholder={categoryName}
            onChange={event => update({
              ...question,
              categories: question.categories.map(item => item.id === category.id ? { ...item, text: event.target.value } : item),
            })}
            onKeyDown={event => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const next = question.categories[index + 1]?.id ?? question.items[0]?.id;
              if (next) refs.current.get(next)?.focus();
            }}
          />
          <button
            type="button"
            className="quiz-remove-item"
            disabled={question.categories.length <= 2}
            aria-label={removeCategoryName}
            title={removeCategoryName}
            onClick={() => update({
              ...question,
              categories: question.categories.filter(item => item.id !== category.id),
              items: question.items.map(item => ({ ...item, categoryIds: item.categoryIds.filter(id => id !== category.id) })),
            })}
          ><Icon name="close" /></button>
        </div>;
      }}
      renderItem={(item, index) => {
        const termName = t.term.replace("{number}", String(index + 1));
        const removeTermName = t.removeTerm.replace("{number}", String(index + 1));
        return <div className="category-matrix-edit">
          <input
            ref={bindInput(item.id)}
            value={item.text}
            aria-label={termName}
            maxLength={1000}
            placeholder={termName}
            onChange={event => update({
              ...question,
              items: question.items.map(entry => entry.id === item.id ? { ...entry, text: event.target.value } : entry),
            })}
            onKeyDown={event => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              const next = question.items[index + 1]?.id;
              if (next) refs.current.get(next)?.focus();
              else addTerm();
            }}
          />
          <button
            type="button"
            className="quiz-remove-item"
            disabled={question.items.length <= 2}
            aria-label={removeTermName}
            title={removeTermName}
            onClick={() => update({ ...question, items: question.items.filter(entry => entry.id !== item.id) })}
          ><Icon name="close" /></button>
        </div>;
      }}
    />
    <div className="category-matrix-actions">
      <button type="button" className="text-button" disabled={question.items.length >= 20} onClick={addTerm}>{t.addTerm}</button>
      <button type="button" className="text-button" disabled={question.categories.length >= 9} onClick={addCategory}>{t.addCategory}</button>
      <span className="small-label">{t.categoryTermsCount.replace("{count}", String(question.items.length))}</span>
    </div>
  </div>;
}

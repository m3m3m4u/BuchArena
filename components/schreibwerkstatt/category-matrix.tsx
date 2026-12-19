"use client";

import type { ReactNode } from "react";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LatexText } from "./latex-text";

type Item = { id: string; text: string };
export function CategoryMatrix({ categories, items, value, onToggle, disabled = false, labels: t, renderCategory, renderItem, rowStates }: {
  categories: Item[]; items: Item[]; value: Record<string, string[]>;
  onToggle: (itemId: string, categoryId: string, checked: boolean) => void;
  disabled?: boolean; labels: Dictionary["workshop"]["quiz"]["formats"];
  renderCategory?: (category: Item, index: number) => ReactNode;
  renderItem?: (item: Item, index: number) => ReactNode;
  rowStates?: Record<string, "correct" | "incorrect">;
}) {
  const editable = Boolean(renderCategory || renderItem);
  return <div className="category-matrix-scroll" role="region" aria-label={t.matrixTitle} tabIndex={0}>
    <table className={`category-matrix${editable ? " is-editable" : ""}`}>
      <caption className="sr-only">{t.matrixTitle}</caption>
      <thead><tr><th scope="col">{t.matrixTerm}</th>{categories.map((category, index) => <th scope="col" key={category.id}>
        {renderCategory ? renderCategory(category, index) : <LatexText>{category.text}</LatexText>}
      </th>)}</tr></thead>
      <tbody>{items.map((item, index) => {
        const itemLabel = item.text.trim() || t.term.replace("{number}", String(index + 1));
        const rowState = rowStates?.[item.id];
        return <tr key={item.id} className={rowState ? `is-${rowState}` : undefined}>
          <th scope="row">{renderItem ? renderItem(item, index) : <span className="category-matrix-term-label"><span><LatexText>{item.text}</LatexText></span>{rowState && <span className="quiz-part-mark" aria-hidden="true">{rowState === "correct" ? "✓" : "✕"}</span>}</span>}</th>
          {categories.map((category, categoryIndex) => {
            const categoryLabel = category.text.trim() || t.category.replace("{number}", String(categoryIndex + 1));
            return <td key={category.id}><label className="category-matrix-check">
              <input type="checkbox" checked={value[item.id]?.includes(category.id) ?? false} disabled={disabled}
                aria-label={`${itemLabel}: ${categoryLabel}`}
                onChange={event => onToggle(item.id, category.id, event.target.checked)} />
              <span className="category-matrix-mark" aria-hidden="true">×</span>
            </label></td>;
          })}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}

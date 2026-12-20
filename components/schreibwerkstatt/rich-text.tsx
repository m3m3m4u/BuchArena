import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { PreviewDocument } from "@/lib/schreibwerkstatt/domain/catalog";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { LatexText, MathFormula } from "./latex-text";
import { splitRichTextLatex } from "@/lib/schreibwerkstatt/domain/rich-text-latex";
import { isSafeImageSrc, isSafeLinkHref, isValidImageWidth, parseInternalMediaId } from "@/lib/schreibwerkstatt/domain/rich-text";
import { isBuiltinExampleAssetUrl } from "@/lib/schreibwerkstatt/domain/lesson-input";
import { coverImageLoader, imageDeviceSizes } from "@/lib/schreibwerkstatt/domain/image-variant";
import { ExternalMedia } from "./external-media";

type GlossaryTerm = { term: string; definition: string };
type Json = PreviewDocument["content"][number];

function isObject(value: Json): value is { [key: string]: Json } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function textAlignAttr(attrs: { [key: string]: Json }): "left" | "center" | "right" | "justify" | undefined {
  return typeof attrs.textAlign === "string" && ["left", "center", "right", "justify"].includes(attrs.textAlign)
    ? (attrs.textAlign as "left" | "center" | "right" | "justify")
    : undefined;
}

function buildImageStyle(width: Json | undefined, align: "left" | "center" | "right" | undefined): CSSProperties {
  const style: CSSProperties = { maxWidth: "100%", height: "auto" };
  if (width !== undefined && width !== null && isValidImageWidth(width)) {
    const raw = String(width);
    style.width = raw.endsWith("%") ? raw : `${parseInt(raw, 10)}px`;
  }
  if (align === "center") {
    style.display = "block";
    style.marginLeft = "auto";
    style.marginRight = "auto";
  } else if (align === "left") {
    style.float = "left";
    style.marginRight = "1rem";
    style.marginBottom = "0.5rem";
  } else if (align === "right") {
    style.float = "right";
    style.marginLeft = "1rem";
    style.marginBottom = "0.5rem";
  }
  return style;
}

export function RichText({ document, glossary, labels, idPrefix }: {
  document: PreviewDocument; glossary: GlossaryTerm[]; labels: Dictionary["player"]; idPrefix: string;
}) {
  const seen = new Set<string>();
  const terms = glossary.flatMap(value => {
    const term = value.term.trim();
    const normalized = term.toLocaleLowerCase();
    if (!term || !value.definition.trim() || seen.has(normalized)) return [];
    seen.add(normalized);
    return [{ ...value, term }];
  });
  const expression = terms.length ? new RegExp(`(?<![\\p{L}\\p{N}_])(${terms.map(term => term.term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|")})(?![\\p{L}\\p{N}_])`, "giu") : null;
  function renderText(text: string): ReactNode {
    if (!expression) return text;
    return text.split(expression).map((part, index) => {
      const termIndex = terms.findIndex(term => term.term.toLocaleLowerCase() === part.toLocaleLowerCase());
      return termIndex < 0 ? part : <button type="button" className="glossary-word" popoverTarget={`${idPrefix}-term-${termIndex}`} key={index}>{part}</button>;
    });
  }
  function render(node: Json, key: string, depth: number, inCode = false): ReactNode {
    if (!isObject(node) || depth > 20) return null;
    if (node.type === "text" && typeof node.text === "string") {
      const code = inCode || (Array.isArray(node.marks) && node.marks.some(mark => isObject(mark) && mark.type === "code"));
      let text: ReactNode = code ? node.text : renderText(node.text);
      if (Array.isArray(node.marks)) for (const mark of node.marks) {
        if (!isObject(mark)) continue;
        if (mark.type === "bold") text = <strong>{text}</strong>;
        if (mark.type === "italic") text = <em>{text}</em>;
        if (mark.type === "underline") text = <u>{text}</u>;
        if (mark.type === "strike") text = <s>{text}</s>;
        if (mark.type === "code") text = <code>{node.text}</code>;
        if (mark.type === "highlight") text = <mark>{text}</mark>;
        if (mark.type === "link" && isObject(mark.attrs) && isSafeLinkHref(mark.attrs.href)) {
          text = <a href={mark.attrs.href} target="_blank" rel="noopener noreferrer">{text}</a>;
        }
      }
      return <Fragment key={key}>{text}</Fragment>;
    }
    const codeBlock = inCode || node.type === "codeBlock";
    const children = Array.isArray(node.content) && depth < 20 ? (codeBlock
      ? node.content.slice(0, 5000).map((child, index) => render(child, `${key}-${index}`, depth + 1, true))
      : splitRichTextLatex(node.content.slice(0, 5000)).map((part, index) => part.type === "math"
        ? <MathFormula key={`${key}-${index}`} latex={part.latex} display={part.display} source={part.source} />
        : render(part.node, `${key}-${index}`, depth + 1))) : null;
    const attrs = node.attrs !== undefined && isObject(node.attrs) ? node.attrs : {};
    const span = (value: Json | undefined) => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 100 ? value : undefined;
    const cellAttributes = { colSpan: span(attrs.colspan), rowSpan: span(attrs.rowspan), "data-align": typeof attrs.align === "string" && ["left", "center", "right", "justify"].includes(attrs.align) ? attrs.align : undefined };
    switch (node.type) {
      case "paragraph": return <p key={key} data-align={textAlignAttr(attrs)}>{children}</p>;
      case "heading": {
        const align = textAlignAttr(attrs);
        if (attrs.level === 1) return <h1 key={key} data-align={align}>{children}</h1>;
        if (attrs.level === 3) return <h3 key={key} data-align={align}>{children}</h3>;
        return <h2 key={key} data-align={align}>{children}</h2>;
      }
      case "image": {
        if (!isSafeImageSrc(attrs.src)) return null;
        const src = attrs.src;
        const alt = typeof attrs.alt === "string" ? attrs.alt : "";
        const align = typeof attrs.align === "string" && ["left", "center", "right"].includes(attrs.align)
          ? (attrs.align as "left" | "center" | "right")
          : undefined;
        const style = buildImageStyle(attrs.width, align);
        const internalMediaId = parseInternalMediaId(src);
        if (internalMediaId !== null) {
          const widthAttr = attrs.width !== undefined && attrs.width !== null && isValidImageWidth(attrs.width) ? String(attrs.width) : null;
          const desktopSize = widthAttr && !widthAttr.endsWith("%") ? `${Math.min(1600, Math.max(64, parseInt(widthAttr, 10)))}px` : "800px";
          const sizes = `(max-width: 46rem) calc(100vw - 2.5rem), ${desktopSize}`;
          const srcSet = imageDeviceSizes.map((w) => `${coverImageLoader({ src, width: w })} ${w}w`).join(", ");
          // eslint-disable-next-line @next/next/no-img-element
          return <img key={key} src={coverImageLoader({ src, width: 960 })} srcSet={srcSet} sizes={sizes} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="prose-image" data-align={align} style={style} />;
        }
        // eslint-disable-next-line @next/next/no-img-element
        const img = <img key={key} src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="prose-image" data-align={align} style={style} />;
        return isBuiltinExampleAssetUrl(src) ? img : <ExternalMedia key={key} src={src}>{img}</ExternalMedia>;
      }
      case "bulletList": return <ul key={key}>{children}</ul>;
      case "orderedList": return <ol key={key} start={typeof attrs.start === "number" && Number.isSafeInteger(attrs.start) && attrs.start > 0 ? attrs.start : undefined}>{children}</ol>;
      case "listItem": return <li key={key}>{children}</li>;
      case "blockquote": return <blockquote key={key}>{children}</blockquote>;
      case "codeBlock": return <pre key={key}><code>{children}</code></pre>;
      case "hardBreak": return <br key={key} />;
      case "horizontalRule": return <hr key={key} />;
      case "table": return <div className="table-scroll" key={key} tabIndex={0} role="region" aria-label={labels.tableAria ?? "Tabelle"}><table><tbody>{children}</tbody></table></div>;
      case "tableRow": return <tr key={key}>{children}</tr>;
      case "tableHeader": return <th key={key} {...cellAttributes}>{children}</th>;
      case "tableCell": return <td key={key} {...cellAttributes}>{children}</td>;
      default: return null;
    }
  }

  return <div className="prose">{document.content.slice(0, 5000).map((node, index) => render(node, `${idPrefix}-${index}`, 0))}{terms.map((term, index) => <div className="glossary-popover" id={`${idPrefix}-term-${index}`} popover="auto" key={term.term}><p className="small-label">{labels.glossary}</p><h3>{term.term}</h3><p><LatexText>{term.definition}</LatexText></p><button type="button" className="button button-secondary" popoverTarget={`${idPrefix}-term-${index}`} popoverTargetAction="hide">{labels.closeGlossary}</button></div>)}</div>;
}

"use client";

import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { Icon } from "./icon";

export function WorkshopFaq() {
  const locale = ("de" as const);
  const dict = getDictionary(locale);
  const heading = dict.workshop.sections.faq;
  const f = dict.platformUi.faq;
  return <details className="draft-section workshop-editor-section">
    <summary><Icon name="chevron" /><h2>{heading}</h2></summary>
    <div className="workshop-editor-section-body workshop-faq">
      <details>
        <summary>{f.typesSummary}</summary>
        <p>{f.typesIntro}</p>
        <ul>
          {f.typesBullets.map((item) => (
            <li key={item.bold}><strong>{item.bold}</strong> {item.text}</li>
          ))}
        </ul>
      </details>
      <details>
        <summary>{f.hintsSummary}</summary>
        <p>{f.hintsPart1}<strong>{f.hintsTipBold}</strong>{f.hintsPart2}<strong>{f.hintsExplanationBold}</strong>{f.hintsPart3}<strong>{f.hintsIconBold}</strong>{f.hintsPart4}</p>
      </details>
      <details>
        <summary>{f.mediaSummary}</summary>
        <p>{f.mediaBody}</p>
      </details>
      <details>
        <summary>{f.aiSummary}</summary>
        <p>{f.aiP1Part1}<strong>{f.aiP1Bold}</strong>{f.aiP1Part2}</p>
        <p>{f.aiP2Part1}<strong>{f.aiP2ActionsBold}</strong>{f.aiP2Part2}<strong>{f.aiP2TemplateBold}</strong> (<code>{f.aiP2TemplateCode}</code>){f.aiP2Part3}<strong>{f.aiP2OpenBold}</strong>{f.aiP2Part4}</p>
      </details>
      <details>
        <summary>{f.previewSummary}</summary>
        <p>{f.previewP1Part1}<strong>{f.previewP1Bold}</strong>{f.previewP1Part2}</p>
        <p>{f.previewP2Part1}<strong>{f.previewP2Bold}</strong>{f.previewP2Part2}</p>
      </details>
      <details>
        <summary>{f.formulaSummary}</summary>
        <p>{f.formulaPart1}<code>{f.formulaCode}</code>{f.formulaPart2}</p>
      </details>
      <details>
        <summary>{f.latexSummary}</summary>
        <p>{f.latexP1Part1}<code>{f.latexInline1}</code>{f.latexP1Part2}<code>{f.latexInline2}</code>{f.latexP1Part3}<code>{f.latexBlock1}</code>{f.latexP1Part4}<code>{f.latexBlock2}</code>{f.latexP1Part5}</p>
        <p>{f.latexP2}</p>
      </details>
      <details>
        <summary>{f.renderedSummary}</summary>
        <p>{f.renderedBody}</p>
      </details>
    </div>
  </details>;
}

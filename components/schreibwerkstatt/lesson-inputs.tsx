import type { LessonInput } from "@/lib/schreibwerkstatt/domain/lesson-input";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { RichText } from "./rich-text";
import { LessonMedia } from "./lesson-media";
import { LatexText } from "./latex-text";

export function LessonInputs({ blocks, glossary, labels, idPrefix, videoPositions, onVideoPosition }: {
  blocks: LessonInput[]; glossary: { term: string; definition: string }[];
  labels: Dictionary["player"]; idPrefix: string;
  videoPositions?: Record<string, number>; onVideoPosition?: (id: string, seconds: number) => void;
}) {
  return <div className="lesson-inputs">{blocks.map((block) => <section className="lesson-input" id={`${idPrefix}-block-${block.id}`} key={block.id}>
    {block.title && <h3><LatexText>{block.title}</LatexText></h3>}
    {block.type === "richText" ? <RichText document={block.document} glossary={glossary} labels={labels} idPrefix={`${idPrefix}-${block.id}`} /> : <LessonMedia block={block} labels={labels} position={videoPositions?.[block.id]} onPosition={onVideoPosition} />}
  </section>)}</div>;
}

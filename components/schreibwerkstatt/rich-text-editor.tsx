"use client";

import { useEffect } from "react";
import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TableKit } from "@tiptap/extension-table";
import Highlight from "@tiptap/extension-highlight";
import { richTextDocumentSchema, type RichTextDocument } from "@/lib/schreibwerkstatt/domain/rich-text";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { FormulaTool } from "./formula-tool";

export function RichTextEditor({ document, onChange, onInvalid, labels, inputLabel }: {
  document: RichTextDocument;
  onChange: (value: RichTextDocument) => void;
  onInvalid: () => void;
  labels: Dictionary["workshop"]["format"];
  inputLabel: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] }, link: false }), TableKit.configure({ table: { resizable: false, renderWrapper: true } }), Highlight],
    // The shared schema validates each JSON node before it reaches Tiptap.
    content: document as JSONContent,
    editorProps: { attributes: { class: "richtext-body prose", role: "textbox", "aria-label": inputLabel, "aria-multiline": "true", spellcheck: "true" } },
    onUpdate: ({ editor }) => {
      const result = richTextDocumentSchema.safeParse(editor.getJSON());
      if (result.success) onChange(result.data);
      else onInvalid();
    },
  });

  const state = useEditorState({ editor, selector: ({ editor }) => ({
    bold: editor?.isActive("bold") ?? false,
    italic: editor?.isActive("italic") ?? false,
    underline: editor?.isActive("underline") ?? false,
    highlight: editor?.isActive("highlight") ?? false,
    bullet: editor?.isActive("bulletList") ?? false,
    ordered: editor?.isActive("orderedList") ?? false,
    quote: editor?.isActive("blockquote") ?? false,
    code: editor?.isActive("codeBlock") ?? false,
    table: editor?.isActive("table") ?? false,
    heading: editor?.isActive("heading", { level: 2 }) ? "2" : editor?.isActive("heading", { level: 3 }) ? "3" : "p",
    undo: editor?.can().undo() ?? false,
    redo: editor?.can().redo() ?? false,
  }) });

  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(document)) {
      editor.commands.setContent(document as JSONContent, { emitUpdate: false });
    }
  }, [editor, document]);

  if (!editor || !state) return <div className="editor-loading" role="status">{labels.loading}</div>;
  return <div className="richtext-editor">
    <div className="format-toolbar" role="toolbar" aria-label={labels.label}>
      <span className="select-wrap"><select aria-label={labels.blockType} value={state.heading} onChange={(event) => { const value = event.target.value; if (value === "p") editor.chain().focus().setParagraph().run(); else editor.chain().focus().setHeading({ level: value === "2" ? 2 : 3 }).run(); }}><option value="p">{labels.paragraph}</option><option value="2">{labels.heading2}</option><option value="3">{labels.heading3}</option></select></span>
      <button type="button" aria-pressed={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>{labels.bold}</button>
      <button type="button" aria-pressed={state.italic} onClick={() => editor.chain().focus().toggleItalic().run()}>{labels.italic}</button>
      <button type="button" aria-pressed={state.underline} onClick={() => editor.chain().focus().toggleUnderline().run()}>{labels.underline}</button>
      <button type="button" aria-pressed={state.highlight} onClick={() => editor.chain().focus().toggleHighlight().run()}>{labels.highlight}</button>
      <button type="button" aria-pressed={state.bullet} onClick={() => editor.chain().focus().toggleBulletList().run()}>{labels.bulletList}</button>
      <button type="button" aria-pressed={state.ordered} onClick={() => editor.chain().focus().toggleOrderedList().run()}>{labels.orderedList}</button>
      <button type="button" aria-pressed={state.quote} onClick={() => editor.chain().focus().toggleBlockquote().run()}>{labels.quote}</button>
      <button type="button" aria-pressed={state.code} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>{labels.code}</button>
      <button type="button" disabled={state.table} onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>{labels.table}</button>
      <FormulaTool disabled={state.code || editor.isActive("code")} onInsert={source => editor.chain().focus().insertContent({ type: "text", text: source }).run()} />
      <button type="button" disabled={!state.undo} onClick={() => editor.chain().focus().undo().run()}>{labels.undo}</button>
      <button type="button" disabled={!state.redo} onClick={() => editor.chain().focus().redo().run()}>{labels.redo}</button>
    </div>
    {state.table && <div className="format-toolbar table-toolbar" role="toolbar" aria-label={labels.tableLabel}>
      <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>{labels.addRow}</button>
      <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>{labels.addColumn}</button>
      <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>{labels.deleteRow}</button>
      <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>{labels.deleteColumn}</button>
      <button type="button" onClick={() => editor.chain().focus().deleteTable().run()}>{labels.deleteTable}</button>
    </div>}
    <EditorContent editor={editor} />
  </div>;
}

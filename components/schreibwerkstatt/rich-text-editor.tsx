"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type JSONContent } from "@tiptap/react";
import { NodeSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import TiptapLink from "@tiptap/extension-link";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import Highlight from "@tiptap/extension-highlight";
import {
  isSafeImageSrc,
  isSafeLinkHref,
  isValidImageWidth,
  richTextDocumentSchema,
  type RichTextDocument,
} from "@/lib/schreibwerkstatt/domain/rich-text";
import { uploadTypes, type UploadMime } from "@/lib/schreibwerkstatt/domain/media-upload";
import { mediaUploadFailure } from "@/lib/schreibwerkstatt/domain/media-storage";
import type { Dictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { FormulaTool } from "./formula-tool";
import { MediaPickerDialog } from "./media-library";

const SchreibwerkstattImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const sw = el.style.width;
          if (sw.endsWith("%")) return sw;
          if (sw.endsWith("px")) return sw.slice(0, -2);
          return el.getAttribute("width") ?? null;
        },
        renderHTML: () => ({}),
      },
      align: {
        default: null,
        parseHTML: (el: HTMLElement) => {
          const s = el.style;
          if (s.marginLeft === "auto" && s.marginRight === "auto") return "center";
          if (s.float === "left") return "left";
          if (s.float === "right") return "right";
          return el.getAttribute("data-align") ?? null;
        },
        renderHTML: () => ({}),
      },
      mediaId: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("data-media-id") ?? null,
        renderHTML: () => ({}),
      },
    };
  },
  renderHTML({ node, HTMLAttributes }: { node: { attrs: Record<string, unknown> }; HTMLAttributes: Record<string, unknown> }) {
    const width = node.attrs.width as string | null;
    const align = node.attrs.align as string | null;
    const mediaId = node.attrs.mediaId as string | null;
    const styles: string[] = [];
    if (width) {
      const w = String(width);
      styles.push(w.endsWith("%") ? `width: ${w}; max-width: 100%` : `width: ${w}px; max-width: 100%`);
    }
    if (align === "center") styles.push("display: block; margin-left: auto; margin-right: auto");
    else if (align === "left") styles.push("float: left; margin-right: 1rem; margin-bottom: 0.5rem");
    else if (align === "right") styles.push("float: right; margin-left: 1rem; margin-bottom: 0.5rem");
    const attrs: Record<string, unknown> = { ...HTMLAttributes };
    if (align) attrs["data-align"] = align;
    if (mediaId) attrs["data-media-id"] = mediaId;
    if (styles.length) attrs.style = styles.join("; ");
    return ["img", attrs];
  },
});

type UrlDialogState = {
  mode: "link" | "image";
  title: string;
  placeholder: string;
  initial: string;
  hasExistingLink?: boolean;
};

export function RichTextEditor({
  document,
  onChange,
  onInvalid,
  labels,
  inputLabel,
  mediaLabels,
}: {
  document: RichTextDocument;
  onChange: (value: RichTextDocument) => void;
  onInvalid: () => void;
  labels: Dictionary["workshop"]["format"];
  inputLabel: string;
  mediaLabels?: Dictionary["media"];
}) {
  const imgInputRef = useRef<HTMLInputElement>(null);
  const urlDialogRef = useRef<HTMLDialogElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);
  const imgNodePosRef = useRef(-1);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [urlDialog, setUrlDialog] = useState<UrlDialogState | null>(null);
  const [urlValue, setUrlValue] = useState("");
  const [urlError, setUrlError] = useState("");

  const [imgWidthInput, setImgWidthInput] = useState("");
  const [imgAlignActive, setImgAlignActive] = useState<string | null>(null);
  const [imgAltInput, setImgAltInput] = useState("");

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false }),
      TiptapLink.configure({
        openOnClick: false,
        autolink: false,
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      SchreibwerkstattImage.configure({ inline: false, allowBase64: false }),
      TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
      Highlight,
    ],
    // The shared schema validates each JSON node before it reaches Tiptap.
    content: document as JSONContent,
    editorProps: {
      attributes: {
        class: "richtext-body prose",
        role: "textbox",
        "aria-label": inputLabel,
        "aria-multiline": "true",
        spellcheck: "true",
      },
      handleClickOn(view, _pos, node, nodePos) {
        if (node.type.name !== "image") return false;
        try {
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
          return true;
        } catch {
          return false;
        }
      },
    },
    onUpdate: ({ editor }) => {
      const result = richTextDocumentSchema.safeParse(editor.getJSON());
      if (result.success) onChange(result.data);
      else onInvalid();
    },
  });

  const state = useEditorState({
    editor,
    selector: ({ editor }) => {
      const sel = editor?.state.selection;
      const isImage = sel instanceof NodeSelection && sel.node.type.name === "image";
      const imgAttrs = isImage ? (sel as NodeSelection).node.attrs : {};
      return {
        bold: editor?.isActive("bold") ?? false,
        italic: editor?.isActive("italic") ?? false,
        underline: editor?.isActive("underline") ?? false,
        highlight: editor?.isActive("highlight") ?? false,
        link: editor?.isActive("link") ?? false,
        bullet: editor?.isActive("bulletList") ?? false,
        ordered: editor?.isActive("orderedList") ?? false,
        quote: editor?.isActive("blockquote") ?? false,
        code: editor?.isActive("codeBlock") ?? false,
        table: editor?.isActive("table") ?? false,
        alignLeft: editor?.isActive({ textAlign: "left" }) ?? false,
        alignCenter: editor?.isActive({ textAlign: "center" }) ?? false,
        alignRight: editor?.isActive({ textAlign: "right" }) ?? false,
        alignJustify: editor?.isActive({ textAlign: "justify" }) ?? false,
        heading: editor?.isActive("heading", { level: 1 })
          ? "1"
          : editor?.isActive("heading", { level: 2 })
            ? "2"
            : editor?.isActive("heading", { level: 3 })
              ? "3"
              : "p",
        undo: editor?.can().undo() ?? false,
        redo: editor?.can().redo() ?? false,
        isImage,
        imgNodePos: isImage ? sel!.from : -1,
        imgWidth: imgAttrs.width != null ? String(imgAttrs.width) : "",
        imgAlign: (imgAttrs.align as string | null) ?? null,
        imgAlt: (imgAttrs.alt as string | null) ?? "",
      };
    },
  });

  useEffect(() => {
    if (editor && JSON.stringify(editor.getJSON()) !== JSON.stringify(document)) {
      editor.commands.setContent(document as JSONContent, { emitUpdate: false });
    }
  }, [editor, document]);

  useEffect(() => {
    if (state?.isImage) {
      imgNodePosRef.current = state.imgNodePos;
      setImgWidthInput(state.imgWidth);
      setImgAlignActive(state.imgAlign);
      setImgAltInput(state.imgAlt);
    }
  }, [state?.isImage, state?.imgNodePos, state?.imgWidth, state?.imgAlign, state?.imgAlt]);

  useEffect(() => {
    if (urlDialog && urlDialogRef.current && !urlDialogRef.current.open) {
      urlDialogRef.current.showModal();
      urlInputRef.current?.focus();
      urlInputRef.current?.select();
    }
  }, [urlDialog]);

  const applyImageAttrs = useCallback(
    (patch: Record<string, unknown>) => {
      if (!editor || imgNodePosRef.current < 0) return;
      const pos = imgNodePosRef.current;
      const node = editor.state.doc.nodeAt(pos);
      if (!node || node.type.name !== "image") return;
      editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, null, { ...node.attrs, ...patch }));
    },
    [editor],
  );

  const applyImageWidth = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      if (!trimmed) {
        applyImageAttrs({ width: null });
        return;
      }
      if (!isValidImageWidth(trimmed)) {
        setUploadError("Ungültige Bildgröße. Erlaubt: 50–2000 px oder 1–100 %.");
        return;
      }
      setUploadError("");
      applyImageAttrs({ width: trimmed.endsWith("%") ? trimmed : trimmed.replace(/px$/i, "") });
    },
    [applyImageAttrs],
  );

  const applyImageAlign = useCallback(
    (align: "left" | "center" | "right" | null) => {
      setImgAlignActive(align);
      applyImageAttrs({ align });
    },
    [applyImageAttrs],
  );

  const applyImageAlt = useCallback(
    (alt: string) => {
      applyImageAttrs({ alt: alt.slice(0, 1000) });
    },
    [applyImageAttrs],
  );

  const openLinkModal = useCallback(() => {
    if (!editor) return;
    const prev = editor.getAttributes("link").href as string | undefined;
    setUrlError("");
    setUrlValue(prev ?? "https://");
    setUrlDialog({
      mode: "link",
      title: "Link einfügen",
      placeholder: "https://beispiel.de",
      initial: prev ?? "https://",
      hasExistingLink: Boolean(prev),
    });
  }, [editor]);

  const openImageUrlModal = useCallback(() => {
    if (!editor) return;
    setUrlError("");
    setUrlValue("https://");
    setUrlDialog({
      mode: "image",
      title: "Bild-URL einfügen",
      placeholder: "https://beispiel.de/bild.jpg",
      initial: "https://",
    });
  }, [editor]);

  const closeUrlDialog = useCallback(() => {
    urlDialogRef.current?.close();
    setUrlDialog(null);
    setUrlError("");
  }, []);

  const confirmUrlDialog = useCallback(
    (event: React.FormEvent) => {
      event.preventDefault();
      if (!editor || !urlDialog) return;
      const trimmed = urlValue.trim();
      if (urlDialog.mode === "link") {
        if (!trimmed) {
          editor.chain().focus().extendMarkRange("link").unsetLink().run();
          closeUrlDialog();
          return;
        }
        if (!isSafeLinkHref(trimmed)) {
          setUrlError("Bitte gib eine gültige Adresse mit https://, http:// oder mailto: ein.");
          return;
        }
        editor.chain().focus().extendMarkRange("link").setLink({ href: trimmed }).run();
        closeUrlDialog();
        return;
      }
      if (!isSafeImageSrc(trimmed)) {
        setUrlError("Bitte gib eine gültige Bild-URL mit https:// ein.");
        return;
      }
      editor.chain().focus().insertContent({ type: "image", attrs: { src: trimmed, mediaId: null, alt: "" } }).run();
      closeUrlDialog();
    },
    [editor, urlDialog, urlValue, closeUrlDialog],
  );

  const handleImageFile = useCallback(
    async (file: File) => {
      if (!editor || uploading) return;
      setUploadError("");
      const spec = Object.hasOwn(uploadTypes, file.type) ? uploadTypes[file.type as UploadMime] : null;
      if (!spec || spec.kind !== "image" || file.size === 0 || file.size > spec.maxBytes) {
        setUploadError("Ungültige Bilddatei. Erlaubt: JPEG, PNG, GIF oder WebP (max. 10 MB).");
        return;
      }
      setUploading(true);
      try {
        const response = await fetch("/api/schreibwerkstatt/media", {
          method: "POST",
          headers: {
            "Content-Type": file.type,
            "X-File-Name": encodeURIComponent(file.name),
          },
          body: file,
        });
        const result = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
        if (!response.ok || !result.id) {
          throw mediaUploadFailure(
            response.status,
            result,
            response.status === 401 || response.status === 403
              ? "Zum Hochladen von Bildern musst du als Kursersteller angemeldet sein."
              : "Bild-Upload fehlgeschlagen.",
          );
        }
        editor
          .chain()
          .focus()
          .insertContent({
            type: "image",
            attrs: {
              src: `/api/schreibwerkstatt/media/${result.id}`,
              mediaId: result.id,
              alt: "",
            },
          })
          .run();
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : "Bild-Upload fehlgeschlagen.");
      } finally {
        setUploading(false);
      }
    },
    [editor, uploading],
  );

  if (!editor || !state) return <div className="editor-loading" role="status">{labels.loading}</div>;

  return (
    <div className="richtext-editor">
      <div className="format-toolbar" role="toolbar" aria-label={labels.label}>
        <span className="select-wrap">
          <select
            aria-label={labels.blockType}
            value={state.heading}
            onChange={(event) => {
              const value = event.target.value;
              if (value === "p") editor.chain().focus().setParagraph().run();
              else editor.chain().focus().setHeading({ level: Number(value) as 1 | 2 | 3 }).run();
            }}
          >
            <option value="p">{labels.paragraph}</option>
            <option value="1">Überschrift 1 (H1)</option>
            <option value="2">{labels.heading2}</option>
            <option value="3">{labels.heading3}</option>
          </select>
        </span>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" aria-pressed={state.bold} title={labels.bold} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBold().run(); }}><strong>B</strong></button>
        <button type="button" aria-pressed={state.italic} title={labels.italic} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleItalic().run(); }}><em>I</em></button>
        <button type="button" aria-pressed={state.underline} title={labels.underline} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleUnderline().run(); }}><u>U</u></button>
        <button type="button" aria-pressed={state.highlight} title={labels.highlight} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleHighlight().run(); }}>{labels.highlight}</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" aria-pressed={state.alignLeft} title="Linksbündig" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign("left").run(); }}>Links</button>
        <button type="button" aria-pressed={state.alignCenter} title="Zentriert" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign("center").run(); }}>Mitte</button>
        <button type="button" aria-pressed={state.alignRight} title="Rechtsbündig" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign("right").run(); }}>Rechts</button>
        <button type="button" aria-pressed={state.alignJustify} title="Blocksatz" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setTextAlign("justify").run(); }}>Block</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" aria-pressed={state.bullet} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBulletList().run(); }}>{labels.bulletList}</button>
        <button type="button" aria-pressed={state.ordered} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleOrderedList().run(); }}>{labels.orderedList}</button>
        <button type="button" aria-pressed={state.quote} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleBlockquote().run(); }}>{labels.quote}</button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().setHorizontalRule().run(); }} title="Trennlinie">—</button>
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" aria-pressed={state.link} title="Link einfügen" onMouseDown={(e) => { e.preventDefault(); openLinkModal(); }}>Link</button>
        <button type="button" disabled={uploading} title="Bild hochladen" onMouseDown={(e) => { e.preventDefault(); imgInputRef.current?.click(); }}>{uploading ? "Lädt …" : "Bild"}</button>
        <button type="button" title="Bild per URL einfügen" onMouseDown={(e) => { e.preventDefault(); openImageUrlModal(); }}>Bild-URL</button>
        {mediaLabels && (
          <MediaPickerDialog
            labels={{ ...mediaLabels, choose: "Mediathek" }}
            kind="image"
            onSelect={(item) => {
              editor
                .chain()
                .focus()
                .insertContent({
                  type: "image",
                  attrs: {
                    src: `/api/schreibwerkstatt/media/${item.id}`,
                    mediaId: item.id,
                    alt: "",
                  },
                })
                .run();
            }}
          />
        )}
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" aria-pressed={state.code} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().toggleCodeBlock().run(); }}>{labels.code}</button>
        <button type="button" disabled={state.table} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(); }}>{labels.table}</button>
        <FormulaTool disabled={state.code || editor.isActive("code")} onInsert={(source) => editor.chain().focus().insertContent({ type: "text", text: source }).run()} />
        <span className="toolbar-sep" aria-hidden="true" />
        <button type="button" disabled={!state.undo} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().undo().run(); }}>{labels.undo}</button>
        <button type="button" disabled={!state.redo} onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().redo().run(); }}>{labels.redo}</button>
        <input
          ref={imgInputRef}
          type="file"
          accept={Object.entries(uploadTypes).filter(([, spec]) => spec.kind === "image").map(([mime]) => mime).join(",")}
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void handleImageFile(file);
          }}
        />
      </div>

      {uploading && <p className="richtext-status" role="status">Bild wird hochgeladen …</p>}
      {uploadError && <p className="richtext-status form-error" role="alert">{uploadError}</p>}

      {state.isImage && (
        <div className="format-toolbar image-toolbar" role="toolbar" aria-label="Bildeinstellungen">
          <span className="image-toolbar-label">Bildgröße:</span>
          <input
            type="text"
            aria-label="Bildbreite"
            value={imgWidthInput}
            placeholder="400"
            onChange={(e) => setImgWidthInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyImageWidth(imgWidthInput); } }}
            onBlur={() => applyImageWidth(imgWidthInput)}
          />
          <span className="image-toolbar-unit">px</span>
          {(["200", "400", "600"] as const).map((val) => (
            <button
              key={val}
              type="button"
              aria-pressed={imgWidthInput === val}
              onMouseDown={(e) => { e.preventDefault(); setImgWidthInput(val); applyImageWidth(val); }}
            >
              {val}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={imgWidthInput === "100%"}
            onMouseDown={(e) => { e.preventDefault(); setImgWidthInput("100%"); applyImageWidth("100%"); }}
          >
            Voll
          </button>
          <span className="toolbar-sep" aria-hidden="true" />
          <span className="image-toolbar-label">Ausrichtung:</span>
          {(["left", "center", "right", null] as const).map((a) => (
            <button
              key={String(a)}
              type="button"
              aria-pressed={imgAlignActive === a}
              onMouseDown={(e) => { e.preventDefault(); applyImageAlign(a); }}
            >
              {a === "left" ? "Links" : a === "center" ? "Mitte" : a === "right" ? "Rechts" : "Normal"}
            </button>
          ))}
          <span className="toolbar-sep" aria-hidden="true" />
          <input
            type="text"
            className="image-alt-input"
            aria-label="Alternativtext"
            placeholder="Alternativtext (optional)"
            maxLength={1000}
            value={imgAltInput}
            onChange={(e) => setImgAltInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyImageAlt(imgAltInput); } }}
            onBlur={() => applyImageAlt(imgAltInput)}
          />
          <button
            type="button"
            className="image-remove-btn"
            onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteSelection().run(); }}
          >
            Entfernen
          </button>
        </div>
      )}

      {state.table && (
        <div className="format-toolbar table-toolbar" role="toolbar" aria-label={labels.tableLabel}>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().addRowAfter().run(); }}>{labels.addRow}</button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().addColumnAfter().run(); }}>{labels.addColumn}</button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteRow().run(); }}>{labels.deleteRow}</button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteColumn().run(); }}>{labels.deleteColumn}</button>
          <button type="button" onMouseDown={(e) => { e.preventDefault(); editor.chain().focus().deleteTable().run(); }}>{labels.deleteTable}</button>
        </div>
      )}

      <EditorContent editor={editor} />

      <dialog
        ref={urlDialogRef}
        className="richtext-url-dialog"
        aria-labelledby="richtext-url-dialog-title"
        onCancel={(event) => {
          event.preventDefault();
          closeUrlDialog();
        }}
      >
        {urlDialog && (
          <form onSubmit={confirmUrlDialog}>
            <h3 id="richtext-url-dialog-title">{urlDialog.title}</h3>
            <label className="field-label">
              Adresse
              <input
                ref={urlInputRef}
                type="url"
                value={urlValue}
                placeholder={urlDialog.placeholder}
                maxLength={2048}
                onChange={(event) => setUrlValue(event.target.value)}
              />
            </label>
            {urlError && <p className="form-error" role="alert">{urlError}</p>}
            <div className="account-actions">
              <button className="button button-primary" type="submit">Einfügen</button>
              {urlDialog.mode === "link" && urlDialog.hasExistingLink && (
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => {
                    editor.chain().focus().extendMarkRange("link").unsetLink().run();
                    closeUrlDialog();
                  }}
                >
                  Link entfernen
                </button>
              )}
              <button className="button button-secondary" type="button" onClick={closeUrlDialog}>Abbrechen</button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}

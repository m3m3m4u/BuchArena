"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { type ConversationDetail } from "@/lib/schreibwerkstatt/domain/messages";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { messageDate, messageRequest as request, messageJson as json } from "@/lib/schreibwerkstatt/message-client";

export function MessageConversation({ id, onRead, onReplied }: { id: string; onRead: () => void; onReplied: () => void }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.messages;
  const date = (value: string) => messageDate(value, locale);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [page, setPage] = useState(1);
  const [epoch, setEpoch] = useState(0);
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [notice, setNotice] = useState("");
  const history = useRef<HTMLOListElement>(null);
  const callbacks = useRef({ onRead, onReplied });
  useEffect(() => { callbacks.current = { onRead, onReplied }; }, [onRead, onReplied]);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy) return; busy = true;
      try {
        const data = await request<ConversationDetail>(`/api/schreibwerkstatt/messages/${id}?page=${page}`, { signal: controller.signal }, t);
        if (controller.signal.aborted) return;
        setDetail(data); setError("");
        if (page === 1 && data.thread.unread && document.visibilityState === "visible") {
          await request(`/api/schreibwerkstatt/messages/${id}`, { ...json("PATCH", { messageId: data.latestMessageId }), signal: controller.signal }, t);
          if (!controller.signal.aborted) callbacks.current.onRead();
        }
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : t.loadConversationError); }
      finally { if (!controller.signal.aborted) setLoading(false); busy = false; }
    }
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [id, page, epoch, t]);
  useEffect(() => {
    if (page === 1 && history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [detail?.latestMessageId, page]);
  async function reply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending || !text.trim()) return;
    setPending(true); setSendError(""); setNotice("");
    try {
      await request(`/api/schreibwerkstatt/messages/${id}`, json("POST", { text: text.trim() }), t);
      setText(""); setLoading(true); setPage(1); setEpoch(value => value + 1); setNotice(t.replySent); callbacks.current.onReplied();
    } catch (failure) { setSendError(failure instanceof Error ? failure.message : t.replyError); }
    finally { setPending(false); }
  }
  return <section className="message-conversation" aria-label={t.conversationAria}>
    {loading && !detail && <p role="status">{t.loadingConversation}</p>}
    {error && <div role="alert"><p className="form-error">{error}</p><button type="button" className="text-button" onClick={() => { setLoading(true); setEpoch(value => value + 1); }}>{t.retry}</button></div>}
    {detail && <><header><p className="eyebrow">{ui.messageCategories[detail.thread.category]}</p><h2>{detail.thread.subject}</h2><p>{t.withCounterpart.replace("{name}", detail.thread.counterpart)}{detail.thread.courseTitle && ` · ${detail.thread.courseTitle}`}</p></header>
      {detail.total > detail.pageSize && <nav className="account-actions message-pagination" aria-label={t.historyPaginationAria}><button type="button" className="text-button" disabled={loading || page * detail.pageSize >= detail.total} onClick={() => { setLoading(true); setPage(value => value + 1); }}>{t.olderMessages}</button><span>{t.pageLabel.replace("{page}", String(page))}</span><button type="button" className="text-button" disabled={loading || page === 1} onClick={() => { setLoading(true); setPage(value => value - 1); }}>{t.newerMessages}</button></nav>}
      <ol ref={history} className="message-history" aria-label={t.historyAria}>{detail.messages.map(message => <li key={message.id} className={message.own ? "message-bubble is-own" : "message-bubble"}><div><strong>{message.own ? t.you : message.senderName}</strong><time dateTime={message.createdAt}>{date(message.createdAt)}</time></div><p>{message.text}</p></li>)}</ol>
      <form className="message-form" onSubmit={reply}><label className="field-label">{t.replyLabel}<textarea required rows={4} maxLength={5000} value={text} onChange={event => setText(event.target.value)} disabled={pending} /></label><small className="muted">{t.charCount.replace("{count}", String(text.length))}</small>{sendError && <p className="form-error" role="alert">{sendError}</p>}{notice && <p role="status">{notice}</p>}<button className="button button-primary" type="submit" disabled={pending || !text.trim()}>{pending ? t.sending : t.sendReply}</button></form>
    </>}
  </section>;
}

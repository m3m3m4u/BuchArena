"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { type MessageInbox } from "@/lib/schreibwerkstatt/domain/messages";
import type { AccountUser } from "@/lib/schreibwerkstatt/account-client";
import { getDictionary } from "@/lib/schreibwerkstatt/i18n/dictionary";
import { MessageComposer } from "./message-composer";
import { MessageConversation } from "./message-conversation";
import { messageDate, messageRequest as request } from "@/lib/schreibwerkstatt/message-client";

export function MessageCenter({ user }: { user: AccountUser }) {
  const locale = ("de" as const);
  const ui = getDictionary(locale).feedbackUi;
  const t = ui.messages;
  const date = (value: string) => messageDate(value, locale);
  const params = useSearchParams();
  const initialCourseId = params.get("kurs") || "";
  const [inbox, setInbox] = useState<MessageInbox | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [composing, setComposing] = useState(Boolean(initialCourseId));
  const [epoch, setEpoch] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    async function load() {
      if (busy) return;
      busy = true;
      try {
        const data = await request<MessageInbox>(`/api/schreibwerkstatt/messages?page=${page}`, { signal: controller.signal }, t);
        if (!controller.signal.aborted) { setInbox(data); setError(""); }
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : t.loadFailed); }
      finally { if (!controller.signal.aborted) setLoading(false); busy = false; }
    }
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = setInterval(refresh, 20000);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, [page, epoch, t]);

  function refresh() { setLoading(true); setEpoch(value => value + 1); }
  function choose(id: string) { setSelected(id); setComposing(false); setNotice(""); }
  return <section className="message-center" aria-label={t.systemAria}>
    <div className="message-toolbar"><p role="status">{inbox ? t.unreadCount.replace("{count}", String(inbox.unreadCount)) : t.inboxDefaultStatus}</p><div className="account-actions"><button className="button button-secondary" type="button" onClick={refresh} disabled={loading}>{t.refresh}</button><button className="button button-primary" type="button" onClick={() => { setComposing(true); setSelected(null); setNotice(""); }}>{t.newMessage}</button></div></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="message-layout">
      <aside className="message-inbox" aria-label={t.inboxAria}><h2>{t.inboxTitle}</h2>
        {loading && !inbox && <p role="status">{t.loading}</p>}
        {inbox && !inbox.total && <p className="muted">{t.emptyInbox}</p>}
        <ul className="message-thread-list">{inbox?.threads.map(thread => <li key={thread.id}><button type="button" className={`message-thread${selected === thread.id && !composing ? " is-selected" : ""}`} aria-current={selected === thread.id && !composing ? "true" : undefined} onClick={() => choose(thread.id)}>
          <span className="message-thread-top"><strong>{thread.counterpart}</strong>{thread.unread && <span className="message-unread">{t.unreadBadge}</span>}</span>
          <span className="message-subject">{thread.subject}</span><small>{ui.messageCategories[thread.category]}{thread.courseTitle && ` · ${thread.courseTitle}`}</small><span className="message-preview muted">{thread.preview}</span><time dateTime={thread.updatedAt}>{date(thread.updatedAt)}</time>
        </button></li>)}</ul>
        {inbox && inbox.total > inbox.pageSize && <nav className="account-actions message-pagination" aria-label={t.paginationAria}><button className="button button-secondary" type="button" disabled={page === 1 || loading} onClick={() => { setLoading(true); setPage(value => value - 1); }}>{t.previous}</button><span>{t.pageLabel.replace("{page}", String(page))}</span><button className="button button-secondary" type="button" disabled={page * inbox.pageSize >= inbox.total || loading} onClick={() => { setLoading(true); setPage(value => value + 1); }}>{t.next}</button></nav>}
      </aside>
      <div className="message-content">{composing ? <MessageComposer key={`compose-${initialCourseId}`} user={user} initialCourseId={initialCourseId} onCancel={() => setComposing(false)} onSent={id => { choose(id); setNotice(t.sentNotice); setPage(1); refresh(); }} /> : selected ? <MessageConversation key={selected} id={selected} onRead={refresh} onReplied={refresh} /> : <div className="message-empty"><h2>{t.emptyHeading}</h2><p>{t.emptyBody}</p><p className="muted">{t.emptyHint}</p></div>}</div>
    </div>
  </section>;
}

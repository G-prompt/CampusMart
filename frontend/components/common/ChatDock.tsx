"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/common/AuthContext";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

type Participant = {name: string; businessName?: string | null};
type Message = {id: string; body: string; senderId: string; createdAt: string};
type Thread = {id: string; otherParty: Participant; product?: {title: string} | null; order?: {id: string} | null};

/** Open a chat from anywhere without navigating away on desktop. */
export function openCampusChat(id: string) {
  if (typeof window === "undefined") return;
  if (window.innerWidth < 1024) {
    window.location.assign(`/messages/${encodeURIComponent(id)}`);
    return;
  }
  window.dispatchEvent(new CustomEvent("campusmart:open-chat", {detail: {id}}));
}

function ChatWindow({id, currentUserId, onClose}: {id:string;currentUserId:string;onClose:()=>void}) {
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [minimised, setMinimised] = useState(false);
  useEffect(()=>{
    const restore=(event:Event)=>{if((event as CustomEvent).detail?.id===id)setMinimised(false)}
    window.addEventListener("campusmart:open-chat",restore)
    return ()=>window.removeEventListener("campusmart:open-chat",restore)
  },[id])
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const newestId = useRef("");

  const load = useCallback(async (signal?: AbortSignal) => {
    const token = window.localStorage.getItem("campusmart-token");
    if (!token) {setError("Sign in to read this conversation.");setLoading(false);return;}
    try {
      const response = await fetch(`${API}/api/messages/conversations/${encodeURIComponent(id)}`, {cache:"no-store", signal, headers:{Authorization:`Bearer ${token}`}});
      const data = await response.json();
      if (!response.ok || !data.success || !data.conversation) throw new Error(data.message || "Unable to load conversation.");
      if (signal?.aborted) return;
      setThread(data.conversation);
      const next: Message[] = Array.isArray(data.messages) ? data.messages : [];
      setMessages(next);
      setError("");
      const newestIncoming = [...next].reverse().find(m => m.senderId !== currentUserId);
      if (newestIncoming && newestIncoming.id !== newestId.current) {
        newestId.current = newestIncoming.id;
        void fetch(`${API}/api/messages/conversations/${encodeURIComponent(id)}/read`, {
          method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},
          body:JSON.stringify({messageId:newestIncoming.id})
        }).catch(()=>{});
      }
    } catch (reason) {
      if (!signal?.aborted) setError(reason instanceof Error ? reason.message : "Unable to load chat.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [id,currentUserId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const poll = window.setInterval(() => {if (document.visibilityState === "visible") void load(controller.signal);}, 10000);
    return () => {controller.abort();window.clearInterval(poll);};
  }, [load]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages.length]);

  const send = async (e:FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    const token = window.localStorage.getItem("campusmart-token");
    if (!token) { setError("Sign in again to continue.");return; }
    setSending(true);setError("");
    try {
      const response = await fetch(`${API}/api/messages/conversations/${encodeURIComponent(id)}/messages`, {
        method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({body})
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to send message.");
      setDraft("");
      await load();
    } catch (reason) {setError(reason instanceof Error ? reason.message : "Message not sent.");}
    finally {setSending(false);}
  };

  const name = thread?.otherParty?.businessName || thread?.otherParty?.name || "Conversation";
  return <section className={`cmx-chat-window ${minimised ? "cmx-chat-minimised" : ""}`} role="region" aria-label={`Chat with ${name}`}>
    <header className="cmx-chat-head"><strong>{name}</strong><div className="flex items-center gap-1">
      <button type="button" onClick={() => setMinimised(value => !value)} aria-label={minimised ? `Restore conversation with ${name}` : `Minimise conversation with ${name}`} title={minimised ? "Restore" : "Minimise"}>{minimised ? "▢" : "−"}</button>
      <button type="button" onClick={onClose} aria-label={`Close conversation with ${name}`} title="Close">✕</button>
    </div></header>
    {!minimised && <>
    {thread?.product?.title && <p className="cmx-chat-context-label" title={thread.product.title}>About: {thread.product.title}</p>}
    <div className="cmx-chat-body" ref={scrollRef} aria-live="polite">
      {loading && <p className="text-xs">Opening conversation…</p>}
      {!loading && messages.length === 0 && <p className="text-xs">No messages yet.</p>}
      {messages.map(message => <div className={`cmx-chat-bubble ${message.senderId === currentUserId ? "own" : ""}`} key={message.id}>
        {message.body}<small>{new Date(message.createdAt).toLocaleTimeString("en-NG",{hour:"2-digit",minute:"2-digit"})}</small>
      </div>)}
    </div>
    {error && <p className="cmx-chat-error" role="alert">{error}</p>}
    <form className="cmx-chat-compose" onSubmit={send}>
      <textarea rows={1} maxLength={2000} value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a message…" aria-label={`Message ${name}`} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}/>
      <button type="submit" disabled={!draft.trim()||sending}>{sending ? "…" : "Send"}</button>
    </form>
    </>}
  </section>;
}

/** At most two chats; newest chat replaces the earliest open chat. No popup on mobile. */
export default function ChatDock() {
  const {user} = useAuth();
  const [ids,setIds] = useState<string[]>([]);
  useEffect(() => {
    const onOpen = (e:Event) => {
      const id = (e as CustomEvent<{id?:string}>).detail?.id;
      if (!id || window.innerWidth < 1024) return;
      setIds(prev => [...prev.filter(item=>item!==id), id].slice(-2));
    };
    window.addEventListener("campusmart:open-chat",onOpen);
    return () => window.removeEventListener("campusmart:open-chat",onOpen);
  }, []);
  useEffect(()=>{if(!user) setIds([]);},[user]);
  if (!user || !ids.length) return null;
  return <div className="cmx-chat-tray" aria-label="Open CampusMart conversations">
    {ids.map(id=><ChatWindow key={user.id+":"+id} id={id} currentUserId={user.id} onClose={()=>setIds(prev=>prev.filter(x=>x!==id))}/>)}
  </div>;
}

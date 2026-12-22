import { useCallback, useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import "./chat.css";

export default function useChat(session) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [unread, setUnread] = useState(0);
  const [ready, setReady] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const log = useRef(null);
  const input = useRef(null);
  const trigger = useRef(null);
  const follow = useRef(true);
  const bindChat = useCallback((socket, id) => {
    socket.on("disconnect", () => setReady(false));
    socket.on("CHAT_HISTORY", (history) => {
      setMessages(history);
      setReady(true);
    });
    socket.on("CHAT_MESSAGE", (message) => {
      setMessages((old) => [...old.slice(-99), message]);
      if (message.peer !== id) setUnread((n) => n + 1);
    });
  }, []);
  useEffect(() => {
    if (open) {
      follow.current = true;
      input.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    setUnread(0);
    if (follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, messages]);
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  async function send() {
    if (!draft.trim() || !ready || sending || !session?.socket.connected)
      return;
    setSending(true);
    setError("");
    follow.current = true;
    try {
      const sent = await session.socket
        .timeout(5000)
        .emitWithAck("CHAT_SEND", draft.trim());
      if (sent) setDraft("");
      else setError("Message rejected. Check your text and try again.");
    } catch {
      setError("Delivery unconfirmed. Check the chat before retrying.");
    } finally {
      setSending(false);
      input.current?.focus();
    }
  }
  const button = (
    <button
      ref={trigger}
      aria-label={
        open
          ? "Close chat"
          : unread
            ? "Open chat, " + unread + " unread"
            : "Open chat"
      }
      aria-expanded={open}
      className="chatToggle"
      onClick={() => setOpen(!open)}
    >
      <MessageCircle />
      {!open && unread > 0 && <span>{unread > 99 ? "99+" : unread}</span>}
    </button>
  );
  const panel = open && (
    <div
      className="chatPanel"
      role="region"
      aria-label="Meeting chat"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="chatHeading">
        <h2>Meeting chat</h2>
        <button aria-label="Dismiss chat" onClick={close}>
          <X />
        </button>
      </div>
      <div className="chatNote">
        Everyone who joins can see the last 100 messages. Chat clears when the
        room empties.
      </div>
      <div
        role="log"
        aria-label="Messages"
        ref={log}
        className="chatLog"
        onScroll={(e) => {
          const el = e.currentTarget;
          follow.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {!messages.length && (
          <div className="chatEmpty">
            <MessageCircle />
            Start the conversation
          </div>
        )}
        {messages.map((m) => {
          const mine = m.peer === session?.id;
          return (
            <div className={mine ? "bubble mine" : "bubble"} key={m.id}>
              <div>
                {mine ? "You" : m.name}{" "}
                <time>
                  {new Date(m.time).toLocaleTimeString([], {
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
              </div>
              {m.text}
            </div>
          );
        })}
      </div>
      {(!ready || error) && (
        <div className="chatNote" role="status">
          {ready ? error : "Waiting for chat connection…"}
        </div>
      )}
      <div className="composer">
        <textarea
          ref={input}
          rows={2}
          aria-label="Message everyone"
          placeholder="Message everyone"
          maxLength={1000}
          readOnly={sending}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button
          className="primary"
          aria-label="Send message"
          disabled={!ready || sending || !draft.trim()}
          onClick={send}
        >
          <Send />
        </button>
      </div>
    </div>
  );
  return { bindChat, button, panel };
}

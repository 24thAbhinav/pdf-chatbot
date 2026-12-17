import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { AlertTriangle, ArrowLeft, Bot, FileText, Loader2, Send, User, X } from 'lucide-react';
import { api, apiErrorMessage } from '../api';
import type { ChatItem, ChatMessage, PdfItem } from '../types';

interface ChatProps {
  pdf: PdfItem;
  chat: ChatItem;
  onBack: () => void;
}

export default function Chat({ pdf, chat, onBack }: ChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    api
      .get(`/chats/${chat.id}/messages`)
      .then((response) => {
        if (!active) return;
        const history: ChatMessage[] = response.data.data.messages.map(
          (m: { role: ChatMessage['role']; content: string }) => ({ role: m.role, content: m.content })
        );
        setMessages(history);
      })
      .catch(() => {
        // No history or network error — start fresh
      })
      .finally(() => {
        if (active) setHistoryLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [chat.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async () => {
    const q = query.trim();
    if (!q || loading) return;

    setQuery('');
    setError(null);
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setLoading(true);

    try {
      const response = await api.post(`/chats/${chat.id}/messages`, { query: q });
      const answer: string = response.data.data.answer;
      setMessages((prev) => [...prev, { role: 'assistant', content: answer }]);
    } catch (err) {
      setError(apiErrorMessage(err));
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <div className="chat-view">
      <header className="chat-header">
        <button className="back-btn" onClick={onBack} title="Back to chats">
          <ArrowLeft size={18} />
          <span className="back-label">Chats</span>
        </button>
        <div className="chat-header-info">
          <FileText size={16} className="chat-header-icon" />
          <span className="chat-header-name" title={pdf.file_name}>{pdf.file_name}</span>
        </div>
        <div className="chat-header-badge">{chat.title}</div>
      </header>

      <div className="messages-area">
        {historyLoaded && messages.length === 0 && !loading && (
          <div className="empty-state">
            <Bot size={36} className="empty-icon" />
            <p className="empty-title">Ask me anything about this PDF</p>
            <p className="empty-subtitle">I'll search through the document chunks and answer based on its content.</p>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`message-row ${msg.role}`}>
            <div className="message-avatar">
              {msg.role === 'user' ? <User size={14} /> : <Bot size={14} />}
            </div>
            <div className="message-bubble">
              <p className="message-text">{msg.content}</p>
            </div>
          </div>
        ))}

        {loading && (
          <div className="message-row assistant">
            <div className="message-avatar"><Bot size={14} /></div>
            <div className="message-bubble thinking">
              <span className="dot" /><span className="dot" /><span className="dot" />
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="chat-error-bar">
          <AlertTriangle size={14} />
          <span>{error}</span>
          <button onClick={() => setError(null)}><X size={14} /></button>
        </div>
      )}

      <div className="input-bar">
        <textarea
          id="chat-input"
          className="chat-input"
          placeholder="Ask a question about the PDF… (Press Enter to send)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={1}
          disabled={loading}
        />
        <button
          id="send-btn"
          className="send-btn"
          onClick={sendMessage}
          disabled={!query.trim() || loading}
          title="Send (Enter)"
        >
          {loading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
        </button>
      </div>
    </div>
  );
}

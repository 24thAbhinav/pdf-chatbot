import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, FileText, Loader2, MessageSquare, Plus } from 'lucide-react';
import { api, apiErrorMessage } from '../api';
import type { ChatItem, PdfItem } from '../types';

interface ChatsProps {
  pdf: PdfItem;
  onBack: () => void;
  onOpenChat: (chat: ChatItem) => void;
}

export default function Chats({ pdf, onBack, onOpenChat }: ChatsProps) {
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get('/chats', { params: { pdf_id: pdf.id } })
      .then((response) => {
        if (active) setChats(response.data.data.chats ?? []);
      })
      .catch((err) => {
        if (active) setError(apiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [pdf.id]);

  const createChat = async () => {
    setCreating(true);
    setError(null);
    try {
      const response = await api.post('/chats', { pdf_id: pdf.id });
      onOpenChat(response.data.data);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="chat-view">
      <header className="chat-header">
        <button className="back-btn" onClick={onBack} title="Back to documents">
          <ArrowLeft size={18} />
          <span className="back-label">All Documents</span>
        </button>
        <div className="chat-header-info">
          <FileText size={16} className="chat-header-icon" />
          <span className="chat-header-name" title={pdf.file_name}>{pdf.file_name}</span>
        </div>
        <div className="chat-header-badge">{chats.length} chats</div>
      </header>

      <div className="chats-area">
        {error && (
          <div className="chat-error-bar">
            <AlertTriangle size={14} />
            <span>{error}</span>
            <button onClick={() => setError(null)}>×</button>
          </div>
        )}

        <button className="new-chat-btn" onClick={createChat} disabled={creating}>
          {creating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
          New chat
        </button>

        {loading && (
          <div className="loading-state">
            <Loader2 size={24} className="animate-spin text-muted" />
            <span>Loading chats…</span>
          </div>
        )}

        {!loading && chats.length === 0 && (
          <div className="empty-state">
            <MessageSquare size={36} className="empty-icon" />
            <p className="empty-title">No chats yet</p>
            <p className="empty-subtitle">Start a new chat to ask questions about this document.</p>
          </div>
        )}

        {!loading && chats.length > 0 && (
          <div className="chats-list">
            {chats.map((chat) => (
              <button key={chat.id} className="chat-row" onClick={() => onOpenChat(chat)}>
                <MessageSquare size={16} className="chat-row-icon" />
                <span className="chat-row-title">{chat.title}</span>
                <span className="chat-row-arrow">→</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

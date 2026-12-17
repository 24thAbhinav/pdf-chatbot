import { useState } from 'react';
import { AuthProvider } from './auth';
import { useAuth } from './auth-context';
import Login from './components/Login';
import Home from './components/Home';
import Chats from './components/Chats';
import Chat from './components/Chat';
import type { ChatItem, PdfItem } from './types';
import './App.css';

type View =
  | { name: 'home' }
  | { name: 'chats'; pdf: PdfItem }
  | { name: 'chat'; pdf: PdfItem; chat: ChatItem };

function Shell() {
  const { user, loading } = useAuth();
  const [view, setView] = useState<View>({ name: 'home' });

  if (loading) {
    return <div className="app-loading">Loading…</div>;
  }

  if (!user) {
    return <Login />;
  }

  if (view.name === 'chats') {
    return (
      <Chats
        pdf={view.pdf}
        onBack={() => setView({ name: 'home' })}
        onOpenChat={(chat) => setView({ name: 'chat', pdf: view.pdf, chat })}
      />
    );
  }

  if (view.name === 'chat') {
    return (
      <Chat
        pdf={view.pdf}
        chat={view.chat}
        onBack={() => setView({ name: 'chats', pdf: view.pdf })}
      />
    );
  }

  return <Home onSelectPdf={(pdf) => setView({ name: 'chats', pdf })} />;
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}

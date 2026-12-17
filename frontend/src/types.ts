export interface User {
  id: number;
  email: string;
  is_admin: boolean;
}

export interface PdfItem {
  id: number;
  file_name: string;
  created_at?: string;
}

export interface ChatItem {
  id: number;
  pdf_id: number;
  title: string;
  created_at?: string;
}

export interface ChatMessage {
  id?: number;
  role: 'user' | 'assistant';
  content: string;
}

-- ==============================================================================
-- Aether AI — Production PostgreSQL / Supabase Migration (001_initial_schema)
-- Run in Supabase SQL Editor or via `supabase db push` when deploying with Supabase.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Users / Profiles
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  display_name TEXT NOT NULL DEFAULT 'Explorer',
  avatar_color TEXT NOT NULL DEFAULT '#38bdf8',
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Conversations
CREATE TABLE IF NOT EXISTS public.conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'New Chat',
  provider TEXT NOT NULL DEFAULT 'gemini',
  model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  system_prompt TEXT,
  is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON public.conversations(user_id, is_archived, is_pinned DESC, updated_at DESC);

-- Messages
CREATE TABLE IF NOT EXISTS public.messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  thinking_summary TEXT,
  thought_signature TEXT,
  interaction_id TEXT,
  provider TEXT,
  model TEXT,
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('streaming', 'completed', 'stopped', 'error')),
  error_message TEXT,
  token_usage JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages(conversation_id, created_at ASC);

-- File Attachments
CREATE TABLE IF NOT EXISTS public.attachments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  conversation_id TEXT REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id TEXT REFERENCES public.messages(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  extracted_text TEXT,
  inline_base64 TEXT,
  status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'error')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_attachments_message
  ON public.attachments(message_id);

CREATE INDEX IF NOT EXISTS idx_attachments_user
  ON public.attachments(user_id, created_at DESC);

-- Row Level Security (when using Supabase Auth directly)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own profile" ON public.users
  FOR ALL USING (auth.uid()::text = id);

CREATE POLICY "Users manage own conversations" ON public.conversations
  FOR ALL USING (auth.uid()::text = user_id);

CREATE POLICY "Users manage own messages" ON public.messages
  FOR ALL USING (auth.uid()::text = user_id);

CREATE POLICY "Users manage own attachments" ON public.attachments
  FOR ALL USING (auth.uid()::text = user_id);

# Aether AI — Full-Stack AI Chatbot Workspace

A production-ready, multi-provider AI chatbot web application built with **Next.js (App Router + TypeScript)**, **Tailwind CSS**, **Google Gemini Interactions API (`@google/genai`)**, **OpenAI / Anthropic / Ollama adapters**, and persistent **SQLite (`node:sqlite`)** with optional **Supabase Postgres** storage.

## Key Capabilities

- **Real Streaming AI Integration (Adapter Architecture):**
  - **Google Gemini (`@google/genai`)**: `gemini-4-hydrogen`, `gemini-4-argon`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-3.5-flash-lite` via server-side SSE streaming, adaptive thinking traces, and native multimodal image/PDF understanding.
  - **OpenAI & Compatible Endpoints**: `gpt-4.1`, `gpt-4o-mini`, or OpenRouter/Groq via `OPENAI_BASE_URL`.
  - **Anthropic Claude**: `claude-sonnet-4-5`, `claude-haiku-4-5`.
  - **Local Ollama**: Run local open-weights models via `OLLAMA_BASE_URL=http://localhost:11434/v1` with zero cloud API keys.
- **Persistent Multi-User Chat History:**
  - Zero-config local SQLite (`data/aether.db` via Node's built-in `node:sqlite`) with WAL mode, automatic migrations, date-grouped sidebar, full-text conversation & message search, pin/archive, inline rename, edit & resend, regenerate, Markdown/JSON export, and optional account registration/sign-in with HTTP-only signed cookies.
  - Ready-to-use PostgreSQL/Supabase migration (`supabase/migrations/001_initial_schema.sql`) and server-side adapter when `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` are configured.
- **Voice & Document Intelligence:**
  - Speech-to-text microphone input via Web Speech API (with Hindi `hi-IN`, Hinglish/India `en-IN`, English, and multi-language support) plus server-side fallback via `gemini-3.5-transcribe`.
  - Text-to-speech playback (Play / Pause / Resume / Stop) per response.
  - Secure file upload and extraction for **PDF**, **CSV**, **TXT**, **Markdown**, **JSON**, source code files, and **images**.
- **Accessible, Futuristic Dark-First UI:**
  - Native `<dialog>` modals and swipeable mobile navigation drawer, `popover="manual"` accessible toast notifications, `light-dark()` CSS tokens with System/Dark/Light switching, KaTeX math rendering, syntax-highlighted code blocks with copy & wrap controls, and IME-safe keyboard shortcuts.

## Getting Started Locally

1. **Install dependencies** (requires Node.js >= 22.18 / 24+):

   ```bash
   npm install
   ```

2. **Configure environment variables**:

   ```bash
   cp .env.example .env.local
   ```

   Edit `.env.local` and add at least one AI provider credential, for example:

   ```env
   GEMINI_API_KEY=your_google_ai_studio_key
   SESSION_SECRET=replace_with_random_64_char_hex_string
   ```

3. **Run in development mode**:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000).

4. **Verify checks & production build**:

   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   npm run start
   ```

## Deployment

- **Docker / VPS / Railway / Fly.io / Cloud Run**: Build with the included `Dockerfile` and mount a persistent volume at `/app/data` for SQLite (or configure Supabase env vars).
- **Vercel + Supabase**: Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL editor and set `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET`, and `GEMINI_API_KEY` in Vercel project settings.

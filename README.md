# Voice Agent

An AI voice assistant prototype similar to [Wispr Flow](https://wisprflow.ai): speak into the microphone, and the system will transcribe your speech to text and automatically perform structured analysis.

## Features

1. **Audio Recording**: In-browser recording with real-time waveform visualization. Upon completion, the audio is converted to `.wav` and uploaded to Supabase Storage.
2. **Transcription**: The backend utilizes Groq's Whisper-large-v3 to convert the audio into text.
3. **Function Processing**: The transcribed text is passed to a Function Dispatcher, which uses a Groq LLM to automatically:
   - Extract to-do items (todos + priorities)
   - Perform sentiment analysis (positive/neutral/negative + confidence score + summary)
4. **Database Storage**: The original text, processed text, and functional result JSON are saved into the Supabase `recordings` table.
5. **Observability**: PostHog tracks product events; LangSmith traces the entire AI pipeline.

**In short: Speak a sentence → Convert to text → Automatically extract todos and sentiment → Save and display on the page.**

## Tech Stack

- **Frontend**: Next.js (App Router), Tailwind CSS, Lucide React
- **Database / Storage**: Supabase (`@supabase/supabase-js`)
- **STT (Speech-to-Text)**: Groq Cloud API (Whisper-large-v3)
- **Function LLM**: Groq (llama-3.3-70b-versatile)
- **Analytics**: PostHog (`posthog-js`)
- **AI Observability**: LangSmith

## Local Development
1. Install dependencies:
```bash
npm install
```

2. Copy the environment variables file and fill in your keys:
```bash
cp .env.example .env.local
```
*Required configurations*: `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`. (PostHog and LangSmith are optional).

3. Execute [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor, and create a public Storage bucket named `recordings`.

4. Start the development server:

```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser to try out the recording feature.

import Groq from "groq-sdk";

let groqClient: Groq | null = null;

export function getGroqClient(): Groq {
  if (!groqClient) {
    const apiKey = process.env.GROQ_API_KEY;
    if (!apiKey) {
      throw new Error("Missing required environment variable: GROQ_API_KEY");
    }
    groqClient = new Groq({ apiKey });
  }
  return groqClient;
}

export const GROQ_WHISPER_MODEL = "whisper-large-v3";
export const GROQ_CHAT_MODEL = "llama-3.3-70b-versatile";

import { z } from "zod";
import { GROQ_CHAT_MODEL, getGroqClient } from "@/lib/groq";
import { withTrace } from "@/lib/langsmith";
import type {
  FeatureResults,
  SentimentFeature,
  TodosFeature,
} from "@/lib/types";

const todosSchema = z.object({
  todos: z.array(
    z.object({
      text: z.string(),
      priority: z.enum(["low", "medium", "high"]),
    }),
  ),
});

const sentimentSchema = z.object({
  label: z.enum(["positive", "neutral", "negative"]),
  score: z.number().min(0).max(1),
  summary: z.string(),
});

async function chatJson(system: string, user: string): Promise<string> {
  const groq = getGroqClient();
  const completion = await groq.chat.completions.create({
    model: GROQ_CHAT_MODEL,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) {
    throw new Error("Groq chat completion returned empty content");
  }
  return content;
}

const extractTodos = withTrace(
  "extract_todos",
  async (transcript: string): Promise<TodosFeature> => {
    const raw = await chatJson(
      `You extract actionable to-do items from voice transcripts.
Return ONLY valid JSON matching this schema:
{"todos":[{"text":"string","priority":"low"|"medium"|"high"}]}
If there are no actionable items, return {"todos":[]}.
Respond in the same language as the transcript.`,
      transcript,
    );

    const parsed = todosSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return { todos: [] };
    }
    return parsed.data;
  },
  "tool",
);

const analyzeSentiment = withTrace(
  "analyze_sentiment",
  async (transcript: string): Promise<SentimentFeature> => {
    const raw = await chatJson(
      `You analyze the overall sentiment of a voice transcript.
Return ONLY valid JSON matching this schema:
{"label":"positive"|"neutral"|"negative","score":0.0-1.0,"summary":"string"}
"score" is confidence from 0 to 1. "summary" is one short sentence.
Respond to "summary" in the same language as the transcript.`,
      transcript,
    );

    const parsed = sentimentSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) {
      return {
        label: "neutral",
        score: 0.5,
        summary: "Unable to determine sentiment.",
      };
    }
    return parsed.data;
  },
  "tool",
);

export const runFunctionDispatcher = withTrace(
  "function_dispatcher",
  async (transcript: string): Promise<FeatureResults> => {
    const [todos, sentiment] = await Promise.all([
      extractTodos(transcript),
      analyzeSentiment(transcript),
    ]);
    return { todos, sentiment };
  },
  "chain",
);

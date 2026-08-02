import { NextResponse } from "next/server";
import { z } from "zod";
import { runFunctionDispatcher } from "@/lib/function-dispatcher";
import { GROQ_WHISPER_MODEL, getGroqClient } from "@/lib/groq";
import { withTrace } from "@/lib/langsmith";
import { createServerClient } from "@/lib/supabase";
import type { ProcessAudioError, ProcessAudioResponse } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const requestSchema = z.object({
  fileUrl: z.string().url(),
  storagePath: z.string().min(1).optional(),
  durationMs: z.number().int().nonnegative().optional(),
});

class PipelineError extends Error {
  stage: NonNullable<ProcessAudioError["stage"]>;
  status: number;

  constructor(
    message: string,
    stage: NonNullable<ProcessAudioError["stage"]>,
    status = 502,
  ) {
    super(message);
    this.name = "PipelineError";
    this.stage = stage;
    this.status = status;
  }
}

function fileNameFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    const base = pathname.split("/").pop();
    if (base && base.includes(".")) return base;
  } catch {
    /* fall through */
  }
  return "audio.wav";
}

const transcribeAudio = withTrace(
  "groq_transcription",
  async (fileUrl: string): Promise<string> => {
    let audioResponse: Response;
    try {
      audioResponse = await fetch(fileUrl);
    } catch (err) {
      throw new PipelineError(
        err instanceof Error ? err.message : "Failed to fetch audio file",
        "fetch",
      );
    }

    if (!audioResponse.ok) {
      throw new PipelineError(
        `Failed to fetch audio (${audioResponse.status})`,
        "fetch",
      );
    }

    const arrayBuffer = await audioResponse.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new PipelineError("Audio file is empty", "fetch", 400);
    }

    const contentType =
      audioResponse.headers.get("content-type") ?? "audio/wav";
    const file = new File([arrayBuffer], fileNameFromUrl(fileUrl), {
      type: contentType,
    });

    try {
      const groq = getGroqClient();
      // Omit `language` so Whisper auto-detects (e.g. Chinese / English).
      const result = await groq.audio.transcriptions.create({
        file,
        model: GROQ_WHISPER_MODEL,
        response_format: "json",
      });
      return (result.text ?? "").trim();
    } catch (err) {
      throw new PipelineError(
        err instanceof Error ? err.message : "Groq transcription failed",
        "transcription",
      );
    }
  },
  "llm",
);

const processAudioPipeline = withTrace(
  "process_audio_pipeline",
  async (input: {
    fileUrl: string;
    storagePath?: string;
    durationMs?: number;
  }): Promise<ProcessAudioResponse> => {
    const rawTranscript = await transcribeAudio(input.fileUrl);
    const processedText = rawTranscript;

    let features;
    try {
      features = await runFunctionDispatcher(rawTranscript || "(empty)");
    } catch (err) {
      throw new PipelineError(
        err instanceof Error ? err.message : "Feature dispatcher failed",
        "features",
      );
    }

    try {
      const supabase = createServerClient();
      const { data, error } = await supabase
        .from("recordings")
        .insert({
          storage_path: input.storagePath ?? null,
          raw_transcript: rawTranscript,
          processed_text: processedText,
          features,
          duration_ms: input.durationMs ?? null,
          status: "completed",
        })
        .select("id")
        .single();

      if (error || !data) {
        throw new PipelineError(
          error?.message ?? "Failed to insert recording",
          "persist",
        );
      }

      return {
        id: data.id as string,
        rawTranscript,
        processedText,
        features,
      };
    } catch (err) {
      if (err instanceof PipelineError) throw err;
      throw new PipelineError(
        err instanceof Error ? err.message : "Persist failed",
        "persist",
      );
    }
  },
  "chain",
);

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const payload: ProcessAudioError = {
      error: "Invalid JSON body",
      stage: "validation",
    };
    return NextResponse.json(payload, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const payload: ProcessAudioError = {
      error: parsed.error.issues.map((i) => i.message).join("; ") || "Invalid request",
      stage: "validation",
    };
    return NextResponse.json(payload, { status: 400 });
  }

  try {
    const result = await processAudioPipeline(parsed.data);
    return NextResponse.json(result satisfies ProcessAudioResponse);
  } catch (err) {
    if (err instanceof PipelineError) {
      const payload: ProcessAudioError = {
        error: err.message,
        stage: err.stage,
      };
      return NextResponse.json(payload, { status: err.status });
    }

    console.error("[process-audio]", err);
    const payload: ProcessAudioError = {
      error: err instanceof Error ? err.message : "Unexpected server error",
      stage: "unknown",
    };
    return NextResponse.json(payload, { status: 500 });
  }
}

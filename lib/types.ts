export type TodoItem = {
  text: string;
  priority: "low" | "medium" | "high";
};

export type TodosFeature = {
  todos: TodoItem[];
};

export type SentimentLabel = "positive" | "neutral" | "negative";

export type SentimentFeature = {
  label: SentimentLabel;
  score: number;
  summary: string;
};

export type FeatureResults = {
  todos: TodosFeature;
  sentiment: SentimentFeature;
};

export type RecordingRow = {
  id: string;
  storage_path: string | null;
  raw_transcript: string | null;
  processed_text: string | null;
  features: FeatureResults | Record<string, unknown>;
  duration_ms: number | null;
  status: string;
  created_at: string;
};

export type ProcessAudioRequest = {
  fileUrl: string;
  storagePath?: string;
  durationMs?: number;
};

export type ProcessAudioResponse = {
  id: string;
  rawTranscript: string;
  processedText: string;
  features: FeatureResults;
};

export type ProcessAudioError = {
  error: string;
  stage?: "validation" | "fetch" | "transcription" | "features" | "persist" | "unknown";
};

export type RecorderStatus =
  | "idle"
  | "requesting_permission"
  | "recording"
  | "uploading"
  | "processing"
  | "done"
  | "error";

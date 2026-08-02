"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Mic,
  Square,
} from "lucide-react";
import { blobToWav } from "@/lib/audio";
import { captureEvent } from "@/lib/posthog";
import { AUDIO_BUCKET, getBrowserSupabase } from "@/lib/supabase";
import type {
  ProcessAudioError,
  ProcessAudioResponse,
  RecorderStatus,
} from "@/lib/types";

function pickMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
  ];
  for (const type of candidates) {
    if (
      typeof MediaRecorder !== "undefined" &&
      MediaRecorder.isTypeSupported(type)
    ) {
      return type;
    }
  }
  return "";
}

function formatMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60)
    .toString()
    .padStart(2, "0");
  const s = (totalSec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

export function Recorder() {
  const [status, setStatus] = useState<RecorderStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [result, setResult] = useState<ProcessAudioResponse | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const timerRef = useRef<number | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopWaveform = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    analyserRef.current = null;
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
  }, []);

  const cleanupStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    mediaRecorderRef.current = null;
  }, []);

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      analyser.getByteTimeDomainData(dataArray);
      const { width, height } = canvas;
      ctx.clearRect(0, 0, width, height);

      ctx.fillStyle = "rgba(15, 23, 42, 0.04)";
      ctx.fillRect(0, 0, width, height);

      const barCount = 48;
      const step = Math.floor(bufferLength / barCount);
      const gap = 2;
      const barWidth = (width - gap * (barCount - 1)) / barCount;

      for (let i = 0; i < barCount; i++) {
        const sample = dataArray[i * step] ?? 128;
        const amplitude = Math.abs(sample - 128) / 128;
        const barHeight = Math.max(4, amplitude * height * 0.9);
        const x = i * (barWidth + gap);
        const y = (height - barHeight) / 2;

        ctx.fillStyle = `rgba(15, 118, 110, ${0.35 + amplitude * 0.65})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 2);
        ctx.fill();
      }

      rafRef.current = requestAnimationFrame(render);
    };

    render();
  }, []);

  const startWaveform = useCallback(
    (stream: MediaStream) => {
      stopWaveform();
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 2048;
      source.connect(analyser);
      audioCtxRef.current = audioCtx;
      analyserRef.current = analyser;
      drawWaveform();
    },
    [drawWaveform, stopWaveform],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current != null) window.clearInterval(timerRef.current);
      stopWaveform();
      cleanupStream();
    };
  }, [cleanupStream, stopWaveform]);

  const resetTimer = () => {
    if (timerRef.current != null) window.clearInterval(timerRef.current);
    timerRef.current = null;
    setElapsedMs(0);
  };

  const processRecording = async (blob: Blob, durationMs: number) => {
    setStatus("uploading");
    setError(null);

    try {
      const wavBlob = await blobToWav(blob);
      const supabase = getBrowserSupabase();
      const storagePath = `${crypto.randomUUID()}.wav`;

      const { error: uploadError } = await supabase.storage
        .from(AUDIO_BUCKET)
        .upload(storagePath, wavBlob, {
          contentType: "audio/wav",
          upsert: false,
        });

      if (uploadError) {
        throw new Error(uploadError.message);
      }

      const { data: publicData } = supabase.storage
        .from(AUDIO_BUCKET)
        .getPublicUrl(storagePath);

      const fileUrl = publicData.publicUrl;
      if (!fileUrl) {
        throw new Error("Failed to resolve public URL for uploaded audio");
      }

      setStatus("processing");

      const response = await fetch("/api/process-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileUrl,
          storagePath,
          durationMs,
        }),
      });

      const payload = (await response.json()) as
        | ProcessAudioResponse
        | ProcessAudioError;

      if (!response.ok || "error" in payload) {
        const err = payload as ProcessAudioError;
        throw new Error(
          err.stage ? `[${err.stage}] ${err.error}` : err.error || "Processing failed",
        );
      }

      setResult(payload);
      setStatus("done");

      captureEvent("transcription_succeeded", {
        recording_id: payload.id,
        char_count: payload.rawTranscript.length,
      });
      captureEvent("feature_api_triggered", {
        recording_id: payload.id,
        features: Object.keys(payload.features),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unexpected error";
      setError(message);
      setStatus("error");
    }
  };

  const startRecording = async () => {
    setError(null);
    setResult(null);
    setStatus("requesting_permission");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        const durationMs = Date.now() - startedAtRef.current;
        stopWaveform();
        cleanupStream();
        resetTimer();

        captureEvent("audio_capture_completed", { duration_ms: durationMs });

        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        chunksRef.current = [];
        void processRecording(blob, durationMs);
      };

      startWaveform(stream);
      recorder.start(250);
      startedAtRef.current = Date.now();
      setStatus("recording");
      captureEvent("audio_capture_started");

      timerRef.current = window.setInterval(() => {
        setElapsedMs(Date.now() - startedAtRef.current);
      }, 200);
    } catch (err) {
      cleanupStream();
      stopWaveform();
      const message =
        err instanceof Error
          ? err.message
          : "Microphone permission denied or unavailable";
      setError(message);
      setStatus("error");
    }
  };

  const stopRecording = () => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
  };

  const isBusy =
    status === "uploading" ||
    status === "processing" ||
    status === "requesting_permission";

  const statusLabel: Record<RecorderStatus, string> = {
    idle: "Ready to record",
    requesting_permission: "Requesting microphone…",
    recording: "Recording…",
    uploading: "Uploading audio…",
    processing: "Transcribing & analyzing…",
    done: "Complete",
    error: "Something went wrong",
  };

  return (
    <div className="mx-auto w-full max-w-xl space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-500">Status</p>
            <p className="text-base font-semibold text-slate-900">
              {statusLabel[status]}
            </p>
          </div>
          <div className="font-mono text-lg tabular-nums text-slate-700">
            {formatMs(elapsedMs)}
          </div>
        </div>

        <div className="mb-5 overflow-hidden rounded-xl bg-slate-50 ring-1 ring-slate-100">
          <canvas
            ref={canvasRef}
            width={640}
            height={120}
            className="h-[120px] w-full"
            aria-hidden
          />
        </div>

        <div className="flex items-center justify-center gap-3">
          {status === "recording" ? (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-rose-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600"
            >
              <Square className="h-4 w-4 fill-current" />
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startRecording()}
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-full bg-teal-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
            >
              {isBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
              {isBusy ? "Working…" : result ? "Record again" : "Start recording"}
            </button>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {result && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-teal-800">
            <CheckCircle2 className="h-5 w-5" />
            <h2 className="text-base font-semibold">Results</h2>
          </div>

          <section>
            <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Transcript
            </h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
              {result.rawTranscript || "(empty)"}
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Sentiment
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-md bg-slate-100 px-2 py-1 font-medium capitalize text-slate-800">
                {result.features.sentiment.label}
              </span>
              <span className="text-slate-500">
                confidence {(result.features.sentiment.score * 100).toFixed(0)}%
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-700">
              {result.features.sentiment.summary}
            </p>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              To-dos
            </h3>
            {result.features.todos.todos.length === 0 ? (
              <p className="text-sm text-slate-500">No actionable items found.</p>
            ) : (
              <ul className="space-y-2">
                {result.features.todos.todos.map((todo, index) => (
                  <li
                    key={`${todo.text}-${index}`}
                    className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                  >
                    <span className="text-slate-800">{todo.text}</span>
                    <span className="shrink-0 rounded bg-white px-2 py-0.5 text-xs font-medium capitalize text-slate-600 ring-1 ring-slate-200">
                      {todo.priority}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

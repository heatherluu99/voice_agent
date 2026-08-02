import { Recorder } from "@/components/Recorder";

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col px-4 py-12 sm:px-6">
      <div className="mx-auto mb-10 max-w-xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
          Voice Agent
        </h1>
        <p className="mt-2 text-sm text-slate-600 sm:text-base">
          Record speech, transcribe with Groq Whisper, and extract todos &amp;
          sentiment.
        </p>
      </div>
      <Recorder />
    </main>
  );
}

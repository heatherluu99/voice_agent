import { traceable } from "langsmith/traceable";

/**
 * Wrap a function with LangSmith tracing.
 * When LANGCHAIN_API_KEY / LANGCHAIN_TRACING_V2 are unset, langsmith no-ops.
 */
export function withTrace<TArgs extends unknown[], TResult>(
  name: string,
  fn: (...args: TArgs) => Promise<TResult>,
  runType: "chain" | "llm" | "tool" | "retriever" = "chain",
): (...args: TArgs) => Promise<TResult> {
  return traceable(fn, {
    name,
    run_type: runType,
    project_name: process.env.LANGCHAIN_PROJECT ?? "voice-agent",
  }) as (...args: TArgs) => Promise<TResult>;
}

export function isLangSmithEnabled(): boolean {
  return (
    process.env.LANGCHAIN_TRACING_V2 === "true" &&
    Boolean(process.env.LANGCHAIN_API_KEY)
  );
}

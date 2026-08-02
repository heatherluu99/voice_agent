import posthog from "posthog-js";

let initialized = false;

export function initPostHog(): typeof posthog | null {
  if (typeof window === "undefined") return null;

  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;
  if (!key) {
    return null;
  }

  if (!initialized) {
    posthog.init(key, {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com",
      capture_pageview: false,
      capture_pageleave: false,
      persistence: "localStorage+cookie",
    });
    initialized = true;
  }

  return posthog;
}

export function getPostHog(): typeof posthog | null {
  if (typeof window === "undefined") return null;
  if (!initialized) return initPostHog();
  return posthog;
}

export function captureEvent(
  event: string,
  properties?: Record<string, unknown>,
): void {
  const client = getPostHog();
  if (!client) return;
  client.capture(event, properties);
}

import type {
  AnalyzeCompletePayload,
  AnalyzeErrorResponse,
  AnalyzeRequest,
  SseErrorEvent,
  SseStageEvent,
} from "./types";

export interface ParsedSseEvent {
  event: string;
  data: string;
}

/**
 * Formats a server-sent event frame using the canonical SSE wire format.
 */
export function formatSseEvent(event: string, data: unknown): string {
  const safeEvent = event.replace(/[\r\n]/g, "").trim() || "message";
  const serialized = JSON.stringify(data);
  return `event: ${safeEvent}\ndata: ${serialized}\n\n`;
}

/**
 * Chunk-boundary-safe SSE parser.
 * Handles \r\n, \n, multi-line data fields, comment heartbeats (": ..."),
 * and frames split mid-header or mid-JSON across arbitrary network chunks.
 */
export function parseSseChunk(
  buffer: string,
  incomingChunk: string
): { events: ParsedSseEvent[]; remainder: string } {
  const combined = buffer + incomingChunk;
  // Normalize CRLF -> LF only for completed boundaries while preserving trailing \r
  const normalized = combined.replace(/\r\n/g, "\n");
  const events: ParsedSseEvent[] = [];

  let cursor = 0;
  while (true) {
    const boundary = normalized.indexOf("\n\n", cursor);
    if (boundary === -1) break;

    const rawFrame = normalized.slice(cursor, boundary);
    cursor = boundary + 2;

    if (!rawFrame.trim()) continue;

    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of rawFrame.split("\n")) {
      if (line.startsWith(":")) continue; // SSE comment / keepalive
      const colonIdx = line.indexOf(":");
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      const rawValue = colonIdx === -1 ? "" : line.slice(colonIdx + 1);
      const value = rawValue.startsWith(" ") ? rawValue.slice(1) : rawValue;

      if (field === "event") {
        eventName = value || "message";
      } else if (field === "data") {
        dataLines.push(value);
      }
    }

    if (dataLines.length > 0) {
      events.push({
        event: eventName,
        data: dataLines.join("\n"),
      });
    }
  }

  return {
    events,
    remainder: normalized.slice(cursor),
  };
}

export interface StreamBriefHandlers {
  onStage?: (event: SseStageEvent) => void;
  onComplete?: (payload: AnalyzeCompletePayload) => void;
  onError?: (err: SseErrorEvent) => void;
}

/**
 * Frontend client helper that posts to /api/analyze and dispatches typed SSE events.
 */
export async function streamBriefAnalysis(
  req: AnalyzeRequest,
  handlers: StreamBriefHandlers,
  signal?: AbortSignal
): Promise<AnalyzeCompletePayload> {
  const response = await fetch("/api/analyze", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(req),
    signal,
  });

  if (!response.ok) {
    let errorMsg = `Analysis request failed (HTTP ${response.status}).`;
    let errorCode = "INTERNAL_ERROR";
    try {
      const errBody = (await response.json()) as Partial<AnalyzeErrorResponse>;
      if (errBody.error) errorMsg = errBody.error;
      if (errBody.code) errorCode = errBody.code;
    } catch {
      // Ignore JSON parse errors on non-JSON error pages
    }
    const errEvent: SseErrorEvent = { error: errorMsg, code: errorCode };
    handlers.onError?.(errEvent);
    throw new Error(errorMsg);
  }

  if (!response.body) {
    const errEvent: SseErrorEvent = {
      error: "Streaming response body was empty.",
      code: "EMPTY_STREAM",
    };
    handlers.onError?.(errEvent);
    throw new Error(errEvent.error);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completedPayload: AnalyzeCompletePayload | null = null;

  const dispatchEvents = (events: ParsedSseEvent[]) => {
    for (const ev of events) {
      if (ev.event === "stage") {
        const parsed = JSON.parse(ev.data) as SseStageEvent;
        handlers.onStage?.(parsed);
      } else if (ev.event === "complete") {
        const parsed = JSON.parse(ev.data) as AnalyzeCompletePayload;
        completedPayload = parsed;
        handlers.onComplete?.(parsed);
      } else if (ev.event === "error") {
        const parsed = JSON.parse(ev.data) as SseErrorEvent;
        handlers.onError?.(parsed);
        throw new Error(parsed.error);
      }
    }
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      const parsed = parseSseChunk(buffer, chunk);
      buffer = parsed.remainder;
      dispatchEvents(parsed.events);
    }

    const tail = decoder.decode();
    if (tail || buffer) {
      const flushed = parseSseChunk(buffer, `${tail}\n\n`);
      dispatchEvents(flushed.events);
    }
  } finally {
    reader.releaseLock();
  }

  if (!completedPayload) {
    const errEvent: SseErrorEvent = {
      error: "Analysis stream ended before completion.",
      code: "INCOMPLETE_STREAM",
    };
    handlers.onError?.(errEvent);
    throw new Error(errEvent.error);
  }

  return completedPayload;
}

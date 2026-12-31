import type { ThreadMessage } from "./schema";

/**
 * Matches common WhatsApp export lines:
 * - [28/12/26, 9:14 PM] Rohan Verma: message
 * - [28/12/2026, 21:14:05] Rohan: message
 * - 29/12/26, 21:05 - Priya: message
 * - 12/29/26, 9:05 PM - Priya: message
 */
const WA_LINE_REGEX =
  /^(?:\[((?:\d{1,2}\/\d{1,2}\/\d{2,4},?\s+)?\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\]\s*|(\d{1,2}\/\d{1,2}\/\d{2,4},?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[APap][Mm])?)\s*[-–]\s*)([^:\n]{1,60}):\s?(.*)$/;

const EMAIL_HEADER_REGEX = /^(From|To|Cc|Subject|Date|Phone|Sent):\s*(.*)$/i;

/**
 * Parses WhatsApp multi-message dumps or email headers into structured ThreadMessages
 * while STRICTLY preserving exact raw character offsets:
 *   rawSource.slice(msg.contentStartOffset, msg.contentEndOffset) === msg.content
 */
export function parseThreadMessages(rawSource: string): ThreadMessage[] {
  if (!rawSource.trim()) return [];

  const lines = splitLinesWithOffsets(rawSource);

  // 1. Try WhatsApp export format
  const waMessages: ThreadMessage[] = [];
  let matchedWaCount = 0;

  for (const line of lines) {
    const match = WA_LINE_REGEX.exec(line.text);
    if (match) {
      matchedWaCount++;
      const timestamp = (match[1] ?? match[2] ?? "").trim();
      const sender = (match[3] ?? "Unknown").trim();
      const content = match[4] ?? "";
      const prefixLength = line.text.length - content.length;
      const contentStartOffset = line.start + prefixLength;
      const contentEndOffset = contentStartOffset + content.length;

      waMessages.push({
        id: `msg-${waMessages.length + 1}`,
        sender,
        timestamp,
        content,
        contentStartOffset,
        contentEndOffset,
        rawStartOffset: line.start,
        rawEndOffset: line.end,
      });
    } else if (waMessages.length > 0 && line.text.trim().length > 0) {
      // Continuation line of the previous WhatsApp bubble
      const prev = waMessages[waMessages.length - 1]!;
      prev.contentEndOffset = line.end;
      prev.rawEndOffset = line.end;
      prev.content = rawSource.slice(prev.contentStartOffset, prev.contentEndOffset);
    }
  }

  if (matchedWaCount >= 1) {
    return waMessages;
  }

  // 2. Try Email header format (From: / Subject: / Phone: / To:)
  let headerEndLineIdx = -1;
  let sender = "Client Email";
  let timestamp: string | undefined;
  const metaParts: string[] = [];

  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const line = lines[i]!;
    if (line.text.trim().length === 0) {
      if (metaParts.length > 0) {
        headerEndLineIdx = i;
        break;
      }
      continue;
    }
    const headerMatch = EMAIL_HEADER_REGEX.exec(line.text);
    if (headerMatch) {
      const key = (headerMatch[1] ?? "").toLowerCase();
      const value = (headerMatch[2] ?? "").trim();
      if (key === "from") sender = value || sender;
      else if (key === "date" || key === "sent") timestamp = value;
      else metaParts.push(`${headerMatch[1]}: ${value}`);
      headerEndLineIdx = i;
    } else {
      break;
    }
  }

  if (headerEndLineIdx >= 0 && (sender !== "Client Email" || metaParts.length >= 2)) {
    const firstBodyLine = lines
      .slice(headerEndLineIdx + 1)
      .find((l) => l.text.trim().length > 0);
    if (firstBodyLine) {
      const contentStartOffset = firstBodyLine.start;
      const contentEndOffset = rawSource.length;
      return [
        {
          id: "msg-1",
          sender,
          timestamp,
          headerMeta: metaParts.length > 0 ? metaParts.join(" · ") : undefined,
          content: rawSource.slice(contentStartOffset, contentEndOffset),
          contentStartOffset,
          contentEndOffset,
          rawStartOffset: 0,
          rawEndOffset: rawSource.length,
        },
      ];
    }
  }

  // 3. Single plain request fallback
  return [
    {
      id: "msg-1",
      sender: "Client Request",
      content: rawSource,
      contentStartOffset: 0,
      contentEndOffset: rawSource.length,
      rawStartOffset: 0,
      rawEndOffset: rawSource.length,
    },
  ];
}

function splitLinesWithOffsets(
  text: string
): Array<{ text: string; start: number; end: number }> {
  const result: Array<{ text: string; start: number; end: number }> = [];
  let cursor = 0;
  while (cursor <= text.length) {
    const nl = text.indexOf("\n", cursor);
    if (nl === -1) {
      result.push({ text: text.slice(cursor), start: cursor, end: text.length });
      break;
    }
    result.push({ text: text.slice(cursor, nl), start: cursor, end: nl });
    cursor = nl + 1;
  }
  return result;
}

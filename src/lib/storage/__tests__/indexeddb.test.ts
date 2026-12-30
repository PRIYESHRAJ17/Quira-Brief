import { beforeEach, describe, expect, it } from "vitest";
import type { BriefSession } from "@/lib/firewall/schema";
import {
  deleteBriefSession,
  getBriefSession,
  listBriefSessions,
  saveBriefSession,
  wipeAllBriefSessions,
} from "../indexeddb";

function makeSession(id: string, updatedAt: string): BriefSession {
  return {
    id,
    title: `Brief ${id}`,
    createdAt: updatedAt,
    updatedAt,
    rawSource: "Build a modern website quickly",
    maskedSource: "Build a modern website quickly",
    piiShieldEnabled: true,
    piiMap: [],
    detectedDomain: "Marketing Website",
    wasTruncated: false,
    originalLength: 30,
    threadMessages: [],
    vaguenessSpans: [],
    claims: [],
    conflicts: [],
    dependencyTraps: [],
    questions: [],
    briefEdits: {},
    checklistOverrides: {},
    readiness: {
      score: 21,
      rawSubtotal: 21,
      conflictPenalty: 0,
      unresolvedConflicts: 0,
      verdict: "DO_NOT_START",
      verdictLabel: "DO NOT START",
      dimensions: [],
      formulaText: "21/100",
    },
    audit: {
      engine: "heuristic",
      verifiedClaimsCount: 0,
      totalQuotedChecked: 0,
      verifiedQuoteRate: 1,
      blockedClaims: [],
      downgradedClaims: [],
      piiMaskedTokens: 0,
      stageTimingsMs: {
        stage1PreScan: 1,
        stage2aMiner: 0,
        stage2bSkeptic: 0,
        stage3Firewall: 1,
        total: 2,
      },
    },
  };
}

describe("IndexedDB local persistence (in-memory fallback in Node)", () => {
  beforeEach(async () => {
    await wipeAllBriefSessions();
  });

  it("saves, reads, sorts newest-first, deletes, and wipes sessions cleanly", async () => {
    const s1 = makeSession("s1", "2026-12-30T08:00:00.000Z");
    const s2 = makeSession("s2", "2026-12-30T09:00:00.000Z");
    await saveBriefSession(s1);
    await saveBriefSession(s2);

    const list = await listBriefSessions();
    expect(list.map((s) => s.id)).toEqual(["s2", "s1"]);

    const loaded = await getBriefSession("s1");
    expect(loaded?.title).toBe("Brief s1");

    await deleteBriefSession("s2");
    const afterDel = await listBriefSessions();
    expect(afterDel.map((s) => s.id)).toEqual(["s1"]);

    await wipeAllBriefSessions();
    const afterWipe = await listBriefSessions();
    expect(afterWipe).toHaveLength(0);
    expect(await getBriefSession("s1")).toBeNull();
  });
});

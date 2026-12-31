import type { CompiledArtifacts } from "./brief-compiler";
import { humanizePiiTokens, rehydrateText } from "./pii-shield";
import type { RevisionGateReport } from "./revision-gate";
import type { BriefSession } from "./schema";
import { ensureVersions } from "./versioning";

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function maybeRehydrate(text: string, session: BriefSession, clientSafe: boolean): string {
  if (!clientSafe || session.piiMap.length === 0) return humanizePiiTokens(text);
  // NEVER rehydrate raw API keys/JWT/secrets even in client-safe print views!
  return rehydrateText(text, session.piiMap, { includeSecrets: false });
}

/**
 * Generates a self-contained, XSS-proof Swiss editorial HTML document ready for
 * browser Print / Save as PDF sign-off (zero external CDNs or network requests).
 */
export function buildPrintableBriefHtml(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  revisionGate: RevisionGateReport,
  options: { clientSafe: boolean }
): string {
  const { clientSafe } = options;
  const versions = ensureVersions(session);
  const latestVer = versions[versions.length - 1]?.version ?? 1;
  const dateStr = new Date().toISOString().slice(0, 10);

  const safeTitle = escapeHtml(maybeRehydrate(session.title, session, clientSafe));
  const safeDomain = escapeHtml(session.detectedDomain);
  const safeVerdict = escapeHtml(session.readiness.verdictLabel);
  const safeGateVerdict = escapeHtml(revisionGate.verdictLabel);

  const fieldRows = artifacts.briefFields
    .map((field) => {
      const gate = revisionGate.fields.find((g) => g.dim === field.dim);
      const valText = maybeRehydrate(field.value, session, clientSafe);
      const quoteNote =
        !clientSafe && field.evidenceQuote
          ? `<div class="quote">ref: “${escapeHtml(maybeRehydrate(field.evidenceQuote, session, false))}”</div>`
          : "";
      const statusLabel = gate?.status ?? (field.isLockedTbc ? "OPEN_TBC" : "PASS");
      const statusCls =
        statusLabel === "PASS"
          ? "pill-ok"
          : statusLabel === "WARNING_TRAP"
            ? "pill-warn"
            : statusLabel === "OPEN_TBC"
              ? "pill-muted"
              : "pill-err";
      return `
        <tr>
          <td class="col-dim">
            <div class="dim-label">${escapeHtml(field.label)}</div>
            <span class="pill ${statusCls}">${escapeHtml(statusLabel.replace(/_/g, " "))}</span>
          </td>
          <td class="col-val">
            <div class="${field.isLockedTbc ? "tbc" : ""}">${escapeHtml(valText)}</div>
            ${quoteNote}
          </td>
        </tr>`;
    })
    .join("\n");

  const guardrailsHtml =
    artifacts.outOfScopeClauses.length === 0
      ? `<p class="muted">Zero open exclusions — all 6 dimensions are settled for sign-off.</p>`
      : `<ul class="list">${artifacts.outOfScopeClauses
          .map(
            (c) =>
              `<li>${escapeHtml(maybeRehydrate(c.text, session, clientSafe))}</li>`
          )
          .join("\n")}</ul>`;

  const pendingQs = session.questions.filter((q) => q.included && !q.answered);
  const questionsHtml =
    pendingQs.length === 0
      ? `<p class="muted">No open clarification questions remaining.</p>`
      : `<ol class="q-list">${pendingQs
          .map((q) => {
            const opts = q.options
              .map(
                (o, i) =>
                  `<span>(${["a", "b", "c"][i] ?? i + 1}) ${escapeHtml(maybeRehydrate(o, session, clientSafe))}</span>`
              )
              .join(" &nbsp;·&nbsp; ");
            return `<li><strong>[${escapeHtml(q.priority.toUpperCase())}]</strong> ${escapeHtml(maybeRehydrate(q.question, session, clientSafe))}<div class="opts">${opts}</div></li>`;
          })
          .join("\n")}</ol>`;

  const scoreColor =
    session.readiness.verdict === "READY_FOR_SIGN_OFF"
      ? "#0b6e4f"
      : session.readiness.verdict === "PROCEED_WITH_CAUTION"
        ? "#92400e"
        : "#cc3000";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle} — Quira Brief v${latestVer}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 36px 40px;
      font-family: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #171614;
      background: #ffffff;
      font-size: 12.5px;
      line-height: 1.5;
    }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      border-bottom: 2px solid #171614;
      padding-bottom: 16px;
      margin-bottom: 22px;
    }
    .brand { font-size: 10px; letter-spacing: 0.12em; text-transform: uppercase; color: #ff3d00; font-weight: 700; }
    h1 { margin: 4px 0 6px; font-size: 24px; line-height: 1.15; letter-spacing: -0.02em; }
    .meta { font-size: 10.5px; color: #5c5953; text-transform: uppercase; letter-spacing: 0.04em; }
    .score-box {
      border: 1.5px solid ${scoreColor};
      padding: 10px 14px;
      text-align: right;
      min-width: 170px;
    }
    .score-num { font-size: 28px; font-weight: 700; color: ${scoreColor}; line-height: 1; }
    .score-sub { font-size: 9.5px; color: ${scoreColor}; font-weight: 700; text-transform: uppercase; margin-top: 4px; }
    h2 {
      font-size: 10.5px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      border-bottom: 1px solid #d7d3cb;
      padding-bottom: 5px;
      margin: 22px 0 10px;
      color: #171614;
    }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    td { border: 1px solid #d7d3cb; padding: 9px 11px; vertical-align: top; }
    .col-dim { width: 175px; background: #f8f7f4; }
    .dim-label { font-weight: 700; font-size: 12px; margin-bottom: 4px; }
    .tbc { color: #6e6a63; font-style: italic; }
    .quote { margin-top: 5px; font-size: 10px; color: #5c5953; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .pill {
      display: inline-block;
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      padding: 2px 6px;
      border: 1px solid #ccc;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .pill-ok { color: #0b6e4f; border-color: #0b6e4f; background: #eef7f3; }
    .pill-warn { color: #92400e; border-color: #b45309; background: #fef6e7; }
    .pill-muted { color: #5c5953; border-color: #b8b3aa; background: #f3f1ec; }
    .pill-err { color: #cc3000; border-color: #ff3d00; background: #fff1ed; }
    .list, .q-list { margin: 6px 0 0; padding-left: 18px; }
    .list li, .q-list li { margin-bottom: 6px; }
    .opts { margin-top: 2px; font-size: 11px; color: #4a4742; }
    .muted { color: #5c5953; font-size: 11.5px; margin: 4px 0; }
    .signoff {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 28px;
      margin-top: 30px;
      page-break-inside: avoid;
    }
    .sig-box { border-top: 1px solid #171614; padding-top: 6px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #5c5953; }
    .footer {
      margin-top: 24px;
      padding-top: 8px;
      border-top: 1px solid #e5e1d8;
      display: flex;
      justify-content: space-between;
      font-size: 9px;
      color: #6e6a63;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    @media print {
      body { padding: 14mm 12mm; }
      @page { margin: 8mm; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand mono">QUIRA | BRIEF · ${clientSafe ? "CLIENT SIGN-OFF EDITION" : "INTERNAL AUDIT EDITION"}</div>
      <h1>${safeTitle}</h1>
      <div class="meta mono">${safeDomain} · Version v${latestVer} · ${dateStr} · Gate: ${safeGateVerdict}</div>
    </div>
    <div class="score-box mono">
      <div class="score-num">${session.readiness.score}/100</div>
      <div class="score-sub">${safeVerdict}</div>
    </div>
  </div>

  <h2>01 · Confirmed 6-Dimension Project Brief (Zero Silent Assumptions)</h2>
  <table>
    <tbody>${fieldRows}</tbody>
  </table>

  <h2>02 · ${clientSafe ? "Pending Confirmation Before Kickoff" : "Auto-Synced Out-of-Scope & Pending Confirmation Guardrails"}</h2>
  ${guardrailsHtml}

  <h2>03 · Client Clarification Questions (Multiple-Choice)</h2>
  ${questionsHtml}

  <h2>04 · Formal Scope Sign-Off</h2>
  <p class="muted">Signing below confirms only the settled requirements listed above. Any item marked “To be confirmed” remains excluded from fixed price and timeline until confirmed in writing.</p>
  <div class="signoff mono">
    <div>
      <div style="height: 36px;"></div>
      <div class="sig-box">Client Name, Signature &amp; Date</div>
    </div>
    <div>
      <div style="height: 36px;"></div>
      <div class="sig-box">Builder / Team Lead, Signature &amp; Date</div>
    </div>
  </div>

  <div class="footer mono">
    <span>Generated by Quira Brief · Zero-Invention Compiler</span>
    <span>${escapeHtml(session.readiness.formulaText)}</span>
  </div>
</body>
</html>`;
}

/**
 * Prints the self-contained HTML brief via a hidden same-origin iframe (`contentWindow.print()`)
 * so browser popup blockers NEVER block PDF print preview or force a raw `.html` download.
 * Falls back to downloading a self-contained HTML file only if iframe printing throws.
 */
export function openPrintableBrief(
  session: BriefSession,
  artifacts: CompiledArtifacts,
  revisionGate: RevisionGateReport,
  options: { clientSafe: boolean }
): "printed" | "downloaded" {
  const html = buildPrintableBriefHtml(session, artifacts, revisionGate, options);

  if (typeof document !== "undefined") {
    try {
      const iframe = document.createElement("iframe");
      iframe.setAttribute("aria-hidden", "true");
      iframe.setAttribute("sandbox", "allow-modals allow-same-origin");
      iframe.style.position = "fixed";
      iframe.style.right = "0";
      iframe.style.bottom = "0";
      iframe.style.width = "0";
      iframe.style.height = "0";
      iframe.style.border = "0";
      iframe.style.opacity = "0";
      iframe.style.pointerEvents = "none";

      const cleanup = () => {
        window.setTimeout(() => {
          iframe.parentNode?.removeChild(iframe);
        }, 1000);
      };

      iframe.onload = () => {
        try {
          const cw = iframe.contentWindow;
          if (cw) {
            cw.focus();
            cw.print();
          }
        } catch {
          // Ignore post-load errors; caller already sees printed state
        } finally {
          cleanup();
        }
      };

      iframe.srcdoc = html;
      document.body.appendChild(iframe);
      return "printed";
    } catch {
      // Fall through to download fallback below
    }
  }

  // Fallback: download self-contained printable HTML file only if iframe print fails
  const versions = ensureVersions(session);
  const latestVer = versions[versions.length - 1]?.version ?? 1;
  const slug =
    session.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "quira-brief";
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slug}-brief-v${latestVer}.html`;
  a.click();
  URL.revokeObjectURL(url);
  return "downloaded";
}

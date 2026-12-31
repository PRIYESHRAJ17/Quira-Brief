"use client";

import { useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import type { PromptChainStep } from "@/lib/compiler";

interface PromptChainViewProps {
  steps: PromptChainStep[];
  onNotify: (msg: string) => void;
}

export function PromptChainView({ steps, onNotify }: PromptChainViewProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyStep = async (step: PromptChainStep) => {
    try {
      await navigator.clipboard.writeText(step.prompt);
      setCopiedId(step.id);
      onNotify(`Copied Step ${step.step}: ${step.title}`);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === step.id ? null : cur));
      }, 1500);
    } catch {
      onNotify("Clipboard blocked — copy manually from step box");
    }
  };

  return (
    <div className="space-y-3">
      {steps.map((step) => (
        <div key={step.id} className="tick bg-[var(--paper-pure)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                <span className="num font-semibold text-[var(--acc)]">STEP {step.step}/4</span>
                <span className="font-semibold uppercase text-[var(--ink)]">{step.title}</span>
                <span className="border border-[var(--line)] bg-[var(--bg)] px-1.5 py-0.5 text-[8.5px] uppercase text-[var(--ink-2)]">
                  {step.role}
                </span>
                {step.handoffToken && (
                  <span className="inline-flex items-center gap-1 border border-[var(--acc)] bg-[rgba(255,61,0,0.06)] px-1.5 py-0.5 text-[8.5px] text-[var(--acc)]">
                    <Link2 className="h-2.5 w-2.5" />
                    {step.handoffToken}
                  </span>
                )}
              </div>
              <div className="mt-0.5 font-mono text-[9.5px] text-[var(--ink-2)]">
                Output: {step.expectedOutput}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyStep(step)}
              className="inline-flex h-7 cursor-pointer items-center gap-1 border border-[var(--ink)] bg-[var(--paper)] px-2.5 font-mono text-[9.5px] uppercase text-[var(--ink)] hover:bg-[var(--acc)] hover:border-[var(--acc)] hover:text-white"
            >
              {copiedId === step.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedId === step.id ? "Copied" : "Copy Step"}</span>
            </button>
          </div>
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words bg-[var(--dark)] p-3.5 font-mono text-[10.5px] leading-[1.55] text-[#ebe9e4]">
            {step.prompt}
          </pre>
        </div>
      ))}
    </div>
  );
}

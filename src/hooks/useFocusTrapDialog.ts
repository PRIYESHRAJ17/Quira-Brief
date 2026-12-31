"use client";

import { useEffect, useRef, type RefObject } from "react";

// Module-level modal stack so Escape & Tab trapping apply strictly to the top-most open dialog.
const dialogStack: symbol[] = [];
let scrollLockCount = 0;
let savedBodyOverflow = "";

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"]):not([type="hidden"])',
  'select:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  );
  return candidates.filter((el) => {
    if (el.getAttribute("aria-hidden") === "true") return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;
    return el.getClientRects().length > 0;
  });
}

export function useFocusTrapDialog(
  open: boolean,
  onClose: () => void,
  containerRef: RefObject<HTMLElement | null>,
  options: { lockScroll?: boolean } = {}
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const lockScroll = options.lockScroll ?? true;

  useEffect(() => {
    if (!open) return;

    const modalToken = Symbol("dialog");
    dialogStack.push(modalToken);

    const prevFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (lockScroll) {
      if (scrollLockCount === 0) {
        savedBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
      }
      scrollLockCount++;
    }

    // Move focus inside the newly opened dialog cleanly after mount
    const focusTimer = window.setTimeout(() => {
      const root = containerRef.current;
      if (!root) return;
      if (dialogStack[dialogStack.length - 1] !== modalToken) return;
      if (root.contains(document.activeElement)) return;
      const focusables = getFocusableElements(root);
      const target = focusables[0] ?? root;
      target.focus({ preventScroll: true });
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== modalToken) return;

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === "Tab") {
        const root = containerRef.current;
        if (!root) return;
        const focusables = getFocusableElements(root);
        if (focusables.length === 0) {
          e.preventDefault();
          root.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement as HTMLElement | null;

        if (e.shiftKey) {
          if (!active || active === first || !root.contains(active)) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else {
          if (!active || active === last || !root.contains(active)) {
            e.preventDefault();
            first.focus({ preventScroll: true });
          }
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      const idx = dialogStack.lastIndexOf(modalToken);
      if (idx !== -1) dialogStack.splice(idx, 1);

      if (lockScroll) {
        scrollLockCount = Math.max(0, scrollLockCount - 1);
        if (scrollLockCount === 0) {
          document.body.style.overflow = savedBodyOverflow;
        }
      }

      if (prevFocus && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, [open, containerRef, lockScroll]);
}

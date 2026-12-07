function copySyncInDocument(text: string, doc: Document): boolean {
  try {
    if (!doc?.body) return false;
    const activeBefore = doc.activeElement as { focus?: (opts?: FocusOptions) => void } | null;
    const textarea = doc.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("aria-hidden", "true");
    // Position off-screen without readonly/display:none/visibility:hidden so browsers commit native selection copy cleanly
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "-9999px";
    textarea.style.width = "100px";
    textarea.style.height = "40px";
    textarea.style.padding = "0";
    textarea.style.margin = "0";
    textarea.style.border = "0";
    textarea.style.outline = "none";
    textarea.style.opacity = "0";
    textarea.style.fontSize = "16px";
    doc.body.appendChild(textarea);

    const win = doc.defaultView;
    const selection = win?.getSelection?.() || doc.getSelection?.();
    const savedRanges: Range[] = [];
    if (selection) {
      for (let i = 0; i < selection.rangeCount; i++) {
        savedRanges.push(selection.getRangeAt(i));
      }
    }

    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    let copied = false;
    try {
      copied = Boolean(doc.execCommand("copy"));
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
      if (selection) {
        try {
          selection.removeAllRanges();
          for (const range of savedRanges) {
            selection.addRange(range);
          }
        } catch {
          // Ignore selection restoration errors
        }
      }
    }

    if (activeBefore && typeof activeBefore.focus === "function") {
      try {
        activeBefore.focus({ preventScroll: true });
      } catch {
        // Ignore focus restoration errors
      }
    }
    return copied;
  } catch {
    return false;
  }
}

/**
 * Copies exact text to clipboard reliably across standard tabs, popout windows,
 * HTTPS/non-HTTPS contexts, and Document Picture-in-Picture (PiP) windows.
 *
 * Uses navigator.clipboard.writeText() first on the clicked element's window
 * where supported & focused, with a synchronous textarea + execCommand('copy') fallback.
 */
export async function copyTextToClipboard(
  text: unknown,
  targetEl?: EventTarget | { ownerDocument?: Document | null } | null,
  fallbackDoc?: Document | null
): Promise<boolean> {
  if (text === null || text === undefined) return false;
  const value = String(text);
  if (value.length === 0) return false;

  const maybeNode = targetEl as { ownerDocument?: Document | null } | null | undefined;
  const doc = maybeNode?.ownerDocument || fallbackDoc || document;
  const win = doc.defaultView || window;

  // 1. Primary: Modern Clipboard API on the clicked element's own window
  try {
    if (win.isSecureContext && win.navigator?.clipboard && typeof win.navigator.clipboard.writeText === "function") {
      await win.navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Permission denied, non-focused doc, or about:blank PiP restriction -> fall through
  }

  // 2. Fallback: Temporary off-screen textarea selection + execCommand('copy') in the target document
  if (copySyncInDocument(value, doc)) {
    return true;
  }

  // 3. Secondary Clipboard API on main window if different and focused
  try {
    if (
      typeof window !== "undefined" &&
      win !== window &&
      window.isSecureContext &&
      document.hasFocus() &&
      window.navigator?.clipboard &&
      typeof window.navigator.clipboard.writeText === "function"
    ) {
      await window.navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through
  }

  // 4. Last-resort synchronous copy on global document
  if (typeof document !== "undefined" && doc !== document && copySyncInDocument(value, document)) {
    return true;
  }

  return false;
}

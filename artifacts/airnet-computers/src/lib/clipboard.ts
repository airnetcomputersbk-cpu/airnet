function copySyncInDocument(text: string, doc: Document): boolean {
  try {
    const activeBefore = doc.activeElement as { focus?: (opts?: FocusOptions) => void } | null;
    const textarea = doc.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "0";
    textarea.style.width = "2px";
    textarea.style.height = "2px";
    textarea.style.padding = "0";
    textarea.style.margin = "0";
    textarea.style.border = "none";
    textarea.style.outline = "none";
    textarea.style.boxShadow = "none";
    textarea.style.background = "transparent";
    textarea.style.opacity = "0.01";
    textarea.style.zIndex = "2147483647";
    doc.body.appendChild(textarea);
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, text.length);

    // Ensure clipboard payload is explicitly populated even if selection copy is intercepted
    const onCopy = (ev: ClipboardEvent) => {
      if (ev.clipboardData) {
        ev.preventDefault();
        ev.clipboardData.setData("text/plain", text);
      }
    };
    doc.addEventListener("copy", onCopy, true);
    let copied = false;
    try {
      copied = doc.execCommand("copy");
    } finally {
      doc.removeEventListener("copy", onCopy, true);
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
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
 * Copies text to clipboard reliably across standard browser tabs, popout windows,
 * and Document Picture-in-Picture (PiP) portals.
 *
 * Uses duck-typed `ownerDocument` (never `instanceof HTMLElement`, which fails across
 * cross-realm PiP/popout windows) and runs synchronous `execCommand('copy')` first
 * while transient user activation is guaranteed active.
 */
export async function copyTextToClipboard(
  text: string,
  targetEl?: EventTarget | { ownerDocument?: Document | null } | null,
  fallbackDoc?: Document | null
): Promise<boolean> {
  if (!text) return false;

  const maybeNode = targetEl as { ownerDocument?: Document | null } | null | undefined;
  const doc = maybeNode?.ownerDocument || fallbackDoc || document;
  const win = doc.defaultView || window;

  // 1. Synchronous copy inside clicked element's document (works in focused Document PiP & popouts)
  if (copySyncInDocument(text, doc)) {
    return true;
  }

  // 2. Fallback to Clipboard API on the clicked element's window
  try {
    if (win.navigator?.clipboard?.writeText) {
      await win.navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through
  }

  // 3. Fallback to global window navigator.clipboard
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText && win !== window) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Ignore
  }

  // 4. Last-resort synchronous copy on global document
  if (doc !== document && copySyncInDocument(text, document)) {
    return true;
  }

  return false;
}

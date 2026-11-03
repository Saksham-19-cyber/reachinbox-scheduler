"use client";

import { forwardRef, useImperativeHandle, useRef } from "react";
import {
  AlignCenter,
  AlignLeft,
  Bold,
  Italic,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";

export interface RichTextEditorHandle {
  getHTML: () => string;
  getText: () => string;
}

const TOOLS = [
  { cmd: "undo", label: "Undo", icon: Undo2 },
  { cmd: "redo", label: "Redo", icon: Redo2 },
  "sep",
  { cmd: "bold", label: "Bold", icon: Bold },
  { cmd: "italic", label: "Italic", icon: Italic },
  { cmd: "underline", label: "Underline", icon: Underline },
  { cmd: "strikeThrough", label: "Strikethrough", icon: Strikethrough },
  "sep",
  { cmd: "justifyLeft", label: "Align left", icon: AlignLeft },
  { cmd: "justifyCenter", label: "Align center", icon: AlignCenter },
  { cmd: "insertUnorderedList", label: "Bulleted list", icon: List },
  { cmd: "insertOrderedList", label: "Numbered list", icon: ListOrdered },
  { cmd: "formatBlock", arg: "blockquote", label: "Quote", icon: Quote },
  "sep",
  { cmd: "removeFormat", label: "Clear formatting", icon: RemoveFormatting },
] as const;

/** Lightweight rich-text body (contentEditable + toolbar) producing HTML for the email. */
export const RichTextEditor = forwardRef<RichTextEditorHandle, { placeholder?: string }>(function RichTextEditor(
  { placeholder = "Type Your Reply..." },
  ref
) {
  const el = useRef<HTMLDivElement>(null);

  useImperativeHandle(ref, () => ({
    getHTML: () => el.current?.innerHTML ?? "",
    getText: () => el.current?.innerText.trim() ?? "",
  }));

  const exec = (cmd: string, arg?: string) => {
    el.current?.focus();
    document.execCommand(cmd, false, arg);
  };

  return (
    <div className="rounded-xl bg-ink-50">
      <div
        ref={el}
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        className="editor-content min-h-[140px] px-4 pt-3 text-sm text-ink-900 focus:outline-none"
      />
      <div className="flex flex-wrap items-center gap-0.5 px-3 py-2">
        {TOOLS.map((t, i) =>
          t === "sep" ? (
            <span key={i} className="mx-1 h-4 w-px bg-ink-200" />
          ) : (
            <IconButton
              key={t.cmd + i}
              label={t.label}
              // mousedown keeps the text selection inside the editor
              onMouseDown={(e) => {
                e.preventDefault();
                exec(t.cmd, "arg" in t ? t.arg : undefined);
              }}
              className="h-7 w-7"
            >
              <t.icon className="h-3.5 w-3.5" />
            </IconButton>
          )
        )}
      </div>
    </div>
  );
});

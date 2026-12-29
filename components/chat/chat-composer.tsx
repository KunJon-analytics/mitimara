"use client";

import type {
  ChangeEvent,
  FormEvent,
  KeyboardEvent,
  Ref,
} from "react";
import { SendHorizontal, Square } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";

type ChatComposerProps = {
  input: string;
  onInputChange: (event: ChangeEvent<HTMLTextAreaElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onStop: () => void;
  isLoading: boolean;
  maxMessageChars: number;
  showGuestNote: boolean;
  textareaRef: Ref<HTMLTextAreaElement>;
};

export function ChatComposer({
  input,
  onInputChange,
  onSubmit,
  onKeyDown,
  onStop,
  isLoading,
  maxMessageChars,
  showGuestNote,
  textareaRef,
}: ChatComposerProps) {
  return (
    <footer className="shrink-0 border-t border-border bg-background p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3">
      <form onSubmit={onSubmit} className="flex flex-col gap-2">
        <InputGroup className="items-end rounded-sm border-[1.5px] border-input bg-card">
          <InputGroupTextarea
            ref={textareaRef}
            value={input}
            onChange={onInputChange}
            onKeyDown={onKeyDown}
            placeholder="Ask Mara anything about MitiMara..."
            rows={1}
            maxLength={maxMessageChars}
            disabled={isLoading}
            aria-label="Message Mara Assistant"
            className="min-h-11 max-h-28 text-sm shadow-none"
          />
          <InputGroupAddon align="inline-end" className="pb-1.5 pr-1.5">
            {isLoading ? (
              <InputGroupButton
                type="button"
                variant="default"
                size="icon-sm"
                onClick={onStop}
                aria-label="Stop response"
                className="rounded-sm"
              >
                <Square className="size-3.5" aria-hidden="true" />
              </InputGroupButton>
            ) : (
              <InputGroupButton
                type="submit"
                variant="default"
                size="icon-sm"
                disabled={!input.trim()}
                aria-label="Send message"
                className="rounded-sm disabled:opacity-100 disabled:bg-secondary disabled:text-muted-foreground"
              >
                <SendHorizontal className="size-4" aria-hidden="true" />
              </InputGroupButton>
            )}
          </InputGroupAddon>
        </InputGroup>
        {showGuestNote ? (
          <p className="text-xs text-muted-foreground">
            Guest mode · Sign in with Pi for longer chats.
          </p>
        ) : null}
      </form>
    </footer>
  );
}

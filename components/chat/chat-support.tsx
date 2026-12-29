"use client";

import Link from "next/link";
import React, {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { Bot, RotateCcw, X } from "lucide-react";
import { toast } from "sonner";

import useCurrentSession from "../providers/session-provider";
import { ChatComposer } from "./chat-composer";
import { ChatMessageList } from "./chat-message-list";

// Mirrors DEFAULT_MARA_POLICY.maxMessageChars (4000) and
// GUEST_MARA_POLICY.maxMessageChars (600) in lib/ai/rules/mara.ts without
// pulling server-only modules into the client bundle.
const SIGNED_IN_MAX_MESSAGE_CHARS = 4000;
const GUEST_MAX_MESSAGE_CHARS = 600;
const CHAT_TRANSPORT = new DefaultChatTransport({
  api: "/api/ai-chat",
});

type ChatSupportProps = {
  initialOpen?: boolean;
  panelId?: string;
};

export default function ChatSupport({
  initialOpen = false,
  panelId: panelIdProp,
}: ChatSupportProps = {}) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [input, setInput] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);
  const copyResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const generatedPanelId = useId();
  const panelId = panelIdProp ?? generatedPanelId;
  const { session, accessToken } = useCurrentSession();

  const { messages, sendMessage, status, stop, setMessages } = useChat({
    transport: CHAT_TRANSPORT,
    onError(error) {
      toast.error("Mara couldn't answer that right now", {
        description: session.isLoggedIn
          ? "Please try again in a moment, or reach us on Telegram if the limit continues."
          : "Guest chats have shorter limits. Sign in with Pi for longer chats, or reach us on Telegram if you are rate-limited.",
      });
      if (process.env.NODE_ENV === "development") {
        console.error(error);
      }
    },
  });

  const isLoading = status === "submitted" || status === "streaming";
  const maxMessageChars = session.isLoggedIn
    ? SIGNED_IN_MAX_MESSAGE_CHARS
    : GUEST_MAX_MESSAGE_CHARS;

  const closePanel = useCallback(() => {
    setIsOpen(false);
  }, []);

  const closeOnMobile = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(max-width: 639px)").matches
    ) {
      setIsOpen(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true;
      const frame = requestAnimationFrame(() => {
        composerRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const frame = requestAnimationFrame(() => {
        launcherRef.current?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closePanel();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, closePanel]);

  useEffect(() => {
    return () => {
      if (copyResetTimeoutRef.current) {
        clearTimeout(copyResetTimeoutRef.current);
        copyResetTimeoutRef.current = null;
      }
    };
  }, []);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
  };

  const sendPrompt = (rawText: string) => {
    const text = rawText.trim();
    if (!text || isLoading) return;

    const headers: Record<string, string> = {};
    if (session.isLoggedIn && accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    sendMessage({ text }, { headers });
  };

  const submitMessage = () => {
    const text = input.trim();
    if (!text || isLoading) return;

    sendPrompt(text);
    setInput("");
  };

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitMessage();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      if (e.nativeEvent.isComposing) return;
      e.preventDefault();
      submitMessage();
    }
  };

  const startNewChat = () => {
    stop();
    setMessages([]);
    setInput("");
    setCopiedMessageId(null);
    composerRef.current?.focus();
  };

  const copyReply = async (messageId: string, text: string) => {
    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard?.writeText
      ) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(text);
      setCopiedMessageId(messageId);
      if (copyResetTimeoutRef.current) {
        clearTimeout(copyResetTimeoutRef.current);
      }
      copyResetTimeoutRef.current = setTimeout(() => {
        setCopiedMessageId(null);
        copyResetTimeoutRef.current = null;
      }, 1500);
    } catch {
      toast.error("Couldn't copy reply");
    }
  };

  const togglePanel = () => {
    if (isOpen) {
      closePanel();
    } else {
      setIsOpen(true);
    }
  };

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] right-4 z-50 lg:bottom-6 lg:right-6">
      {!isOpen ? (
        <button
          ref={launcherRef}
          type="button"
          onClick={togglePanel}
          aria-label="Open Mara Assistant"
          aria-expanded={false}
          aria-controls={panelId}
          className="flex size-14 items-center justify-center rounded-sm border-[1.5px] border-[var(--depot-yellow)] bg-[var(--depot-green)] text-[var(--depot-yellow)] transition-colors hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <Bot className="size-6" aria-hidden="true" />
        </button>
      ) : null}

      {isOpen ? (
        <section
          id={panelId}
          role="dialog"
          aria-label="Mara Assistant"
          className="fixed inset-0 z-[60] flex h-[100dvh] w-full flex-col bg-background sm:absolute sm:inset-auto sm:bottom-0 sm:right-0 sm:z-50 sm:h-[min(640px,80vh)] sm:w-[420px] sm:rounded-sm sm:border-[1.5px] sm:border-[var(--depot-green)]/50 dark:sm:border-border"
        >
          <header className="shrink-0 border-b border-[var(--depot-yellow)]/30 bg-[var(--depot-green-deep)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] text-[var(--depot-on-green)] sm:pt-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="depot-display text-xl font-extrabold tracking-[-0.015em] text-[var(--depot-on-green)]">
                  Mara Assistant
                </h2>
                <p className="mt-1 text-xs text-[var(--depot-on-green-muted)]">
                  Ask about planting trees, verifying nearby, or funding with
                  Pi.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {messages.length > 0 ? (
                  <button
                    type="button"
                    onClick={startNewChat}
                    aria-label="Start new chat"
                    title="New chat"
                    className="inline-flex size-9 items-center justify-center rounded-sm border border-[var(--depot-yellow)]/35 bg-[var(--depot-green)] text-[var(--depot-on-green)] transition-colors hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={closePanel}
                  aria-label="Close Mara Assistant"
                  className="inline-flex size-9 items-center justify-center rounded-sm border border-[var(--depot-yellow)]/35 bg-[var(--depot-green)] text-[var(--depot-on-green)] transition-colors hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
                >
                  <X className="size-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <nav
              aria-label="Mara quick links"
              className="flex flex-wrap items-center gap-2 pt-2.5"
            >
              <Link
                href="/docs"
                onClick={closeOnMobile}
                className="inline-flex items-center rounded-sm border border-[var(--depot-yellow)]/35 bg-[var(--depot-green)] px-2.5 py-1 text-xs font-medium text-[var(--depot-on-green)] transition-colors hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
              >
                Docs
              </Link>
              <Link
                href="/#faq"
                onClick={closeOnMobile}
                className="inline-flex items-center rounded-sm border border-[var(--depot-yellow)]/35 bg-[var(--depot-green)] px-2.5 py-1 text-xs font-medium text-[var(--depot-on-green)] transition-colors hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
              >
                FAQ
              </Link>
              <Link
                href="/telegram"
                onClick={closeOnMobile}
                className="inline-flex items-center rounded-sm border border-[var(--depot-yellow)]/35 bg-[var(--depot-green)] px-2.5 py-1 text-xs font-medium text-[var(--depot-on-green)] transition-colors hover:border-[var(--depot-yellow)] hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--depot-green-deep)]"
              >
                Telegram
              </Link>
            </nav>
          </header>

          <ChatMessageList
            messages={messages}
            isLoading={isLoading}
            isSubmitted={status === "submitted"}
            isLoggedIn={session.isLoggedIn}
            copiedMessageId={copiedMessageId}
            onSendPrompt={sendPrompt}
            onCopyReply={copyReply}
            onNavigate={closeOnMobile}
          />

          <ChatComposer
            input={input}
            onInputChange={handleInputChange}
            onSubmit={onSubmit}
            onKeyDown={onKeyDown}
            onStop={stop}
            isLoading={isLoading}
            maxMessageChars={maxMessageChars}
            showGuestNote={!session.isLoggedIn && messages.length > 0}
            textareaRef={composerRef}
          />
        </section>
      ) : null}
    </div>
  );
}

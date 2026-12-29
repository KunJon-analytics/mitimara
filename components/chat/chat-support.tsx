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
import { DefaultChatTransport, isTextUIPart, isToolUIPart } from "ai";
import {
  Bot,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  RotateCcw,
  Search,
  SendHorizontal,
  ShieldCheck,
  Square,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Bubble,
  BubbleContent,
} from "@/components/ui/bubble";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from "@/components/ui/marker";
import { cn } from "@/lib/utils";
import useCurrentSession from "../providers/session-provider";
import { MemoizedMarkdown } from "./memoized-markdown";

const STARTER_PROMPTS = [
  "How do I plant a tree and earn Pi?",
  "How can I earn Pi by checking nearby trees?",
  "How do donations and local tree drives work?",
] as const;

// Mirrors DEFAULT_MARA_POLICY.maxMessageChars (4000) and
// GUEST_MARA_POLICY.maxMessageChars (600) in lib/ai/rules.ts without pulling
// server-only modules into the client bundle.
const SIGNED_IN_MAX_MESSAGE_CHARS = 4000;
const GUEST_MAX_MESSAGE_CHARS = 600;
const CHAT_TRANSPORT = new DefaultChatTransport({
  api: "/api/ai-chat",
});

type ChatSupportProps = {
  initialOpen?: boolean;
};

export default function ChatSupport({
  initialOpen = false,
}: ChatSupportProps = {}) {
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [input, setInput] = useState("");
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const wasOpenRef = useRef(false);
  const copyResetTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const panelId = useId();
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

          <div className="min-h-0 flex-1 overflow-hidden">
            <MessageScrollerProvider autoScroll>
              <MessageScroller>
                <MessageScrollerViewport className="px-4 py-4">
                  <MessageScrollerContent className="gap-4">
                    {messages.length === 0 ? (
                      <MessageScrollerItem messageId="empty-state">
                        <div className="flex flex-col gap-3">
                          <p className="text-sm text-muted-foreground">
                            Start with a question or pick a topic:
                          </p>
                          <div className="flex flex-col items-stretch gap-2">
                            {STARTER_PROMPTS.map((prompt) => (
                              <button
                                key={prompt}
                                type="button"
                                onClick={() => sendPrompt(prompt)}
                                disabled={isLoading}
                                className="flex min-h-11 w-full items-center justify-between gap-2 rounded-sm border border-border bg-card px-3 py-2 text-left text-sm font-medium text-card-foreground transition-colors hover:border-primary hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50"
                              >
                                <span>{prompt}</span>
                                <ChevronRight
                                  className="size-4 shrink-0 text-muted-foreground"
                                  aria-hidden="true"
                                />
                              </button>
                            ))}
                          </div>
                          {!session.isLoggedIn ? (
                            <Marker className="pt-1 text-xs">
                              <MarkerIcon>
                                <ShieldCheck />
                              </MarkerIcon>
                              <MarkerContent>
                                Guest mode · Sign in with Pi for longer chats.
                              </MarkerContent>
                            </Marker>
                          ) : null}
                        </div>
                      </MessageScrollerItem>
                    ) : null}

                    {messages.map((message, index) => {
                      const isUser = message.role === "user";
                      const textContent = message.parts
                        .filter(isTextUIPart)
                        .map((part) => part.text)
                        .join("");
                      const toolPart = message.parts.find(isToolUIPart);
                      const isStreamingThisAssistant =
                        isLoading &&
                        message.role === "assistant" &&
                        index === messages.length - 1;

                      return (
                        <MessageScrollerItem
                          key={message.id}
                          messageId={message.id}
                          scrollAnchor={isUser}
                        >
                          <Message align={isUser ? "end" : "start"}>
                            <MessageAvatar
                              className={cn(
                                "size-8 rounded-sm border",
                                isUser
                                  ? "border-border bg-secondary text-secondary-foreground"
                                  : "border-[var(--depot-yellow)]/60 bg-[var(--depot-green)] text-[var(--depot-yellow)]"
                              )}
                            >
                              {isUser ? (
                                <span className="text-xs font-bold">U</span>
                              ) : (
                                <Bot
                                  className="size-4"
                                  aria-hidden="true"
                                />
                              )}
                            </MessageAvatar>
                            <MessageContent className="gap-1.5">
                              <Bubble
                                variant={isUser ? "default" : "card"}
                                align={isUser ? "end" : "start"}
                                className="max-w-[88%]"
                              >
                                <BubbleContent
                                  className={cn(
                                    "rounded-sm border",
                                    isUser
                                      ? "border-primary/20"
                                      : "border-border"
                                  )}
                                >
                                  {textContent ? (
                                    isUser ? (
                                      <span className="block whitespace-pre-wrap">
                                        {textContent}
                                      </span>
                                    ) : (
                                      <MemoizedMarkdown
                                        id={message.id}
                                        content={textContent}
                                        onNavigate={closeOnMobile}
                                      />
                                    )
                                  ) : toolPart ? (
                                    <Marker className="text-xs">
                                      <MarkerIcon>
                                        <Search />
                                      </MarkerIcon>
                                      <MarkerContent>
                                        Searching MitiMara docs...
                                      </MarkerContent>
                                    </Marker>
                                  ) : isStreamingThisAssistant ? (
                                    <Marker className="text-xs">
                                      <MarkerIcon>
                                        <Loader2 className="animate-spin motion-reduce:animate-none" />
                                      </MarkerIcon>
                                      <MarkerContent>
                                        Mara is writing...
                                      </MarkerContent>
                                    </Marker>
                                  ) : !isUser && !isStreamingThisAssistant ? (
                                    <span className="text-sm text-muted-foreground">
                                      I couldn&apos;t finish that reply. Please
                                      try asking again or open{" "}
                                      <Link
                                        href="/docs"
                                        onClick={closeOnMobile}
                                        className="font-medium underline underline-offset-2 hover:opacity-80"
                                      >
                                        /docs
                                      </Link>
                                      .
                                    </span>
                                  ) : null}
                                </BubbleContent>
                              </Bubble>
                              {!isUser &&
                              textContent &&
                              !isStreamingThisAssistant ? (
                                <MessageFooter className="px-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyReply(message.id, textContent)
                                    }
                                    aria-label={
                                      copiedMessageId === message.id
                                        ? "Copied"
                                        : "Copy reply"
                                    }
                                    className="inline-flex items-center gap-1 rounded-sm border border-transparent px-1.5 py-0.5 text-xs font-medium text-foreground/80 transition-colors hover:border-border hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                                  >
                                    {copiedMessageId === message.id ? (
                                      <Check
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Copy
                                        className="size-3.5"
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>
                                      {copiedMessageId === message.id
                                        ? "Copied"
                                        : "Copy"}
                                    </span>
                                  </button>
                                </MessageFooter>
                              ) : null}
                            </MessageContent>
                          </Message>
                        </MessageScrollerItem>
                      );
                    })}

                    {status === "submitted" &&
                    (messages.length === 0 ||
                      messages[messages.length - 1]?.role === "user") ? (
                      <MessageScrollerItem messageId="pending-assistant">
                        <Message align="start">
                          <MessageAvatar className="size-8 rounded-sm border border-[var(--depot-yellow)]/60 bg-[var(--depot-green)] text-[var(--depot-yellow)]">
                            <Bot className="size-4" aria-hidden="true" />
                          </MessageAvatar>
                          <MessageContent className="gap-1.5">
                            <Bubble
                              variant="card"
                              align="start"
                              className="max-w-[88%]"
                            >
                              <BubbleContent className="rounded-sm border border-border">
                                <Marker className="text-xs">
                                  <MarkerIcon>
                                    <Loader2 className="animate-spin motion-reduce:animate-none" />
                                  </MarkerIcon>
                                  <MarkerContent>
                                    Mara is writing...
                                  </MarkerContent>
                                </Marker>
                              </BubbleContent>
                            </Bubble>
                          </MessageContent>
                        </Message>
                      </MessageScrollerItem>
                    ) : null}
                  </MessageScrollerContent>
                </MessageScrollerViewport>
                <MessageScrollerButton className="rounded-sm border-[1.5px] border-border bg-card text-card-foreground hover:bg-muted" />
              </MessageScroller>
            </MessageScrollerProvider>
          </div>

          <footer className="shrink-0 border-t border-border bg-background p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:pb-3">
            <form onSubmit={onSubmit} className="flex flex-col gap-2">
              <InputGroup className="items-end rounded-sm border-[1.5px] border-input bg-card">
                <InputGroupTextarea
                  ref={composerRef}
                  value={input}
                  onChange={handleInputChange}
                  onKeyDown={onKeyDown}
                  placeholder="Ask Mara anything about MitiMara..."
                  rows={1}
                  maxLength={maxMessageChars}
                  disabled={isLoading}
                  aria-label="Message Mara Assistant"
                  className="min-h-11 max-h-28 text-sm shadow-none"
                />
                <InputGroupAddon
                  align="inline-end"
                  className="pb-1.5 pr-1.5"
                >
                  {isLoading ? (
                    <InputGroupButton
                      type="button"
                      variant="default"
                      size="icon-sm"
                      onClick={() => stop()}
                      aria-label="Stop response"
                      className="rounded-sm"
                    >
                      <Square
                        className="size-3.5"
                        aria-hidden="true"
                      />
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
                      <SendHorizontal
                        className="size-4"
                        aria-hidden="true"
                      />
                    </InputGroupButton>
                  )}
                </InputGroupAddon>
              </InputGroup>
              {!session.isLoggedIn && messages.length > 0 ? (
                <p className="text-xs text-muted-foreground">
                  Guest mode · Sign in with Pi for longer chats.
                </p>
              ) : null}
            </form>
          </footer>
        </section>
      ) : null}
    </div>
  );
}

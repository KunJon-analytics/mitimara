"use client";

import Link from "next/link";
import {
  Bot,
  Check,
  ChevronRight,
  Copy,
  Loader2,
  Search,
  ShieldCheck,
} from "lucide-react";
import { isTextUIPart, isToolUIPart } from "ai";
import type { UIMessage } from "ai";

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
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Marker, MarkerContent, MarkerIcon } from "@/components/ui/marker";
import { cn } from "@/lib/utils";
import { MemoizedMarkdown } from "./memoized-markdown";

const STARTER_PROMPTS = [
  "How do I plant a tree and earn Pi?",
  "How can I earn Pi by checking nearby trees?",
  "How do donations and local tree drives work?",
] as const;

type ChatMessageListProps = {
  messages: readonly UIMessage[];
  isLoading: boolean;
  isSubmitted: boolean;
  isLoggedIn: boolean;
  copiedMessageId: string | null;
  onSendPrompt: (prompt: string) => void;
  onCopyReply: (messageId: string, text: string) => void;
  onNavigate: () => void;
};

export function ChatMessageList({
  messages,
  isLoading,
  isSubmitted,
  isLoggedIn,
  copiedMessageId,
  onSendPrompt,
  onCopyReply,
  onNavigate,
}: ChatMessageListProps) {
  return (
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
                          onClick={() => onSendPrompt(prompt)}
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
                    {!isLoggedIn ? (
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
                            : "border-[var(--depot-yellow)]/60 bg-[var(--depot-green)] text-[var(--depot-yellow)]",
                        )}
                      >
                        {isUser ? (
                          <span className="text-xs font-bold">U</span>
                        ) : (
                          <Bot className="size-4" aria-hidden="true" />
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
                              isUser ? "border-primary/20" : "border-border",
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
                                  onNavigate={onNavigate}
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
                                I couldn&apos;t finish that reply. Please try
                                asking again or open{" "}
                                <Link
                                  href="/docs"
                                  onClick={onNavigate}
                                  className="font-medium underline underline-offset-2 hover:opacity-80"
                                >
                                  /docs
                                </Link>
                                .
                              </span>
                            ) : null}
                          </BubbleContent>
                        </Bubble>
                        {!isUser && textContent && !isStreamingThisAssistant ? (
                          <MessageFooter className="px-0">
                            <button
                              type="button"
                              onClick={() =>
                                onCopyReply(message.id, textContent)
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
                                <Copy className="size-3.5" aria-hidden="true" />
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

              {isSubmitted &&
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
                            <MarkerContent>Mara is writing...</MarkerContent>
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
  );
}

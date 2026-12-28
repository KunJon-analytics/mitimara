"use client";

import Link from "next/link";
import React, { useEffect, useRef, useState } from "react";
import { Bot } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatePresence, motion } from "framer-motion";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, isTextUIPart, isToolUIPart } from "ai";
import { toast } from "sonner";

import {
  ChatBubble,
  ChatBubbleAvatar,
  ChatBubbleMessage,
} from "@/components/ui/chat/chat-bubble";
import { ChatMessageList } from "@/components/ui/chat/chat-message-list";
import {
  ExpandableChat,
  ExpandableChatHeader,
  ExpandableChatBody,
  ExpandableChatFooter,
} from "@/components/ui/chat/expandable-chat";
import CodeDisplayBlock from "./code-display-block";
import { MemoizedMarkdown } from "./memoized-markdown";
import ChatInputForm from "./chat-input-form";
import useCurrentSession from "../providers/session-provider";

const STARTER_PROMPTS = [
  "How do I plant a tree and earn Pi?",
  "How can I earn Pi by checking nearby trees?",
  "How do donations and local tree drives work?",
] as const;

export default function ChatSupport() {
  const [input, setInput] = useState("");
  const { session, accessToken } = useCurrentSession();

  const { messages, sendMessage, status } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/ai-chat",
    }),
    onError(error) {
      toast.error("Mara couldn't answer that right now", {
        description: session.isLoggedIn
          ? "Please try again in a moment, or reach us on Telegram if the limit continues."
          : "Guest chats have shorter limits. Sign in with Pi for longer chats, or reach us on Telegram if you are rate-limited.",
      });
      console.log({ error });
    },
  });

  const isLoading = status === "submitted" || status === "streaming";

  const messagesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop =
        messagesContainerRef.current.scrollHeight;
    }
  }, [messages]);

  const handleInputChange = (
    e:
      | React.ChangeEvent<HTMLInputElement>
      | React.ChangeEvent<HTMLTextAreaElement>
  ) => {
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

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitMessage();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  return (
    <ExpandableChat
      icon={<Bot className="h-6 w-6" />}
      size="md"
      position="bottom-right"
    >
      <ExpandableChatHeader className="flex-col justify-center gap-1 text-center">
        <h2 className="font-display text-xl font-bold uppercase leading-none tracking-[-0.015em]">
          Mara Assistant
        </h2>
        <p className="text-sm text-muted-foreground">
          Ask about planting trees, checking nearby trees, or funding with Pi.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
          <Button variant="secondary" asChild>
            <Link href={"/docs"}>Docs</Link>
          </Button>
          <Button variant="secondary" asChild>
            <Link href={"/#faq"}>See FAQ</Link>
          </Button>
          <Button variant="secondary" asChild>
            <Link href={"/telegram"}>Telegram</Link>
          </Button>
        </div>
      </ExpandableChatHeader>
      <ExpandableChatBody>
        <ChatMessageList
          ref={messagesContainerRef}
          className="dark:bg-muted/40"
        >
          {messages.length === 0 ? (
            <div className="space-y-3 p-4">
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
                    className="flex min-h-11 w-full items-center rounded-sm border border-border bg-card px-3 py-2 text-left text-sm font-medium text-card-foreground transition-colors hover:border-primary/60 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <AnimatePresence>
            {messages.map((message, index) => {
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
                <motion.div
                  key={`motion-div-${index}`}
                  layout
                  initial={{ opacity: 0, scale: 1, y: 10, x: 0 }}
                  animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                  exit={{ opacity: 0, scale: 1, y: 1, x: 0 }}
                  transition={{
                    opacity: { duration: 0.1 },
                    layout: {
                      type: "spring",
                      bounce: 0.3,
                      duration: index * 0.05 + 0.2,
                    },
                  }}
                  style={{ originX: 0.5, originY: 0.5 }}
                  className="flex flex-col"
                >
                  <ChatBubble
                    key={message.id}
                    variant={message.role === "user" ? "sent" : "received"}
                  >
                    <ChatBubbleAvatar
                      fallback={message.role === "user" ? "U" : "M"}
                    />
                    <ChatBubbleMessage
                      isLoading={
                        isStreamingThisAssistant && !textContent && !toolPart
                      }
                    >
                      {textContent ? (
                        textContent
                          .split("```")
                          .map((part: string, index: number) => {
                            if (index % 2 === 0) {
                              return (
                                <MemoizedMarkdown
                                  id={`${message.id}-index_${index}`}
                                  key={`${message.id}-index_${index}`}
                                  content={part}
                                />
                              );
                            } else {
                              return (
                                <pre
                                  className="whitespace-pre-wrap pt-2"
                                  key={index}
                                >
                                  <CodeDisplayBlock code={part} />
                                </pre>
                              );
                            }
                          })
                      ) : toolPart ? (
                        <span className="font-light italic">
                          Searching MitiMara documentation...
                        </span>
                      ) : message.role === "assistant" &&
                        !isStreamingThisAssistant ? (
                        <span className="text-sm text-muted-foreground">
                          I couldn&apos;t finish that reply. Please try asking
                          again or open{" "}
                          <Link
                            href="/docs"
                            className="underline underline-offset-2"
                          >
                            /docs
                          </Link>
                          .
                        </span>
                      ) : null}
                    </ChatBubbleMessage>
                  </ChatBubble>
                </motion.div>
              );
            })}
            {status === "submitted" &&
            (messages.length === 0 ||
              messages[messages.length - 1]?.role === "user") ? (
              <motion.div
                key="motion-div-pending-assistant"
                layout
                initial={{ opacity: 0, scale: 1, y: 10, x: 0 }}
                animate={{ opacity: 1, scale: 1, y: 0, x: 0 }}
                exit={{ opacity: 0, scale: 1, y: 1, x: 0 }}
                style={{ originX: 0.5, originY: 0.5 }}
                className="flex flex-col"
              >
                <ChatBubble variant="received">
                  <ChatBubbleAvatar fallback="M" />
                  <ChatBubbleMessage isLoading />
                </ChatBubble>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </ChatMessageList>
      </ExpandableChatBody>
      <ExpandableChatFooter>
        <ChatInputForm
          handleInputChange={handleInputChange}
          input={input}
          isLoading={isLoading}
          onKeyDown={onKeyDown}
          onSubmit={onSubmit}
        />
      </ExpandableChatFooter>
    </ExpandableChat>
  );
}

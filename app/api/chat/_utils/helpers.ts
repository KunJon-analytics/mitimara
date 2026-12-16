import { Document } from "@langchain/core/documents";
import { UIMessage } from "ai";

export const combineDocumentsFn = (docs: Document[]) => {
  const serializedDocs = docs.map((doc) => doc.pageContent);
  return serializedDocs.join("\n\n");
};

export const getMessageText = (message: UIMessage) =>
  message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");

export const formatVercelMessages = (chatHistory: UIMessage[]) => {
  const formattedDialogueTurns = chatHistory.map((message) => {
    const content = getMessageText(message);
    if (message.role === "user") {
      return `Human: ${content}`;
    } else if (message.role === "assistant") {
      return `Assistant: ${content}`;
    } else {
      return `${message.role}: ${content}`;
    }
  });
  return formattedDialogueTurns.join("\n");
};

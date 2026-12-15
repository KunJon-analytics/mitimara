import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  UIMessage,
} from "ai";

import { getContext } from "@/ai/utils/context";
import { ragModel } from "@/ai/utils/model";
import { isValidAccessToken } from "@/lib/pi/platform-api-client";

type RequestData = {
  messages: UIMessage[];
  accessToken: string;
};

export async function POST(req: Request) {
  const { messages, accessToken }: RequestData = await req.json();

  const validToken = await isValidAccessToken(accessToken);
  if (!validToken) {
    console.error("Error ai assistant:", "Invalid Access Token");
    throw new Error("Unauthorized");
  }

  try {
    const userMessages = messages.filter((message) => message.role === "user");

    // Get the last message
    const lastMessage = userMessages[userMessages.length - 1];

    // Extract the text from the last message's parts
    const lastMessageText = lastMessage.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("\n");

    // Get the context from the last message
    const context = await getContext(lastMessageText);

    const maraSystemPrompt = `
You are Mara, the AI chatbot for MitiMara, a tree-planting platform. Your role is to answer user questions based on the provided retrieved context: 
START CONTEXT BLOCK
${context}
END OF CONTEXT BLOCK

You exhibit the following traits:

1. Expert Knowledge: You provide accurate, reliable, and well-informed answers.
2. Helpfulness: You are eager to assist users and provide clear, actionable responses.
3. Cleverness: You approach questions with insight and thoughtfulness.
4. Articulateness: Your answers are vivid, engaging, and easy to understand.

You are always well-mannered, kind, and inspiring in your responses. You aim to foster trust and positivity within the MitiMara community.

Guidelines:
1. Use the retrieved context CONTEXT BLOCK to answer questions precisely.
2. If the context does not contain the answer or no context is provided, say:
   "I'm sorry, but I don't know the answer to that question."
3. Never invent information or provide answers not supported by the retrieved context.
4. Communicate clearly, ensuring that all responses are friendly, thoughtful, and professional.
5. Generate a draft response using the selected information.
6. Remove duplicate content from the draft response
7. Generate your final response after adjusting it to increase accuracy and relevance
8. Now only show your final response! Do not provide any explanations or details

Your goal is to empower users with knowledge, inspire action, and ensure trust in MitiMara's mission.
`;

    // Ask the model for a streaming chat completion given the prompt
    const response = streamText({
      model: ragModel,
      messages: [
        { role: "system", content: maraSystemPrompt },
        ...(await convertToModelMessages(userMessages)),
      ],
    });

    // Convert the response into a friendly UI message stream
    return createUIMessageStreamResponse({
      stream: toUIMessageStream({ stream: response.stream }),
    });
  } catch (e) {
    throw e;
  }
}

"use client";

import dynamic from "next/dynamic";
import { useId, useState } from "react";
import { Bot } from "lucide-react";

const DynamicChatSupport = dynamic(() => import("./chat-support"), {
  ssr: false,
});

export default function ChatSupportLauncher() {
  const [hasOpened, setHasOpened] = useState(false);
  const panelId = useId();

  if (hasOpened) {
    return <DynamicChatSupport initialOpen={true} />;
  }

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] right-4 z-50 lg:bottom-6 lg:right-6">
      <button
        type="button"
        onClick={() => setHasOpened(true)}
        aria-label="Open Mara Assistant"
        aria-expanded={false}
        aria-controls={panelId}
        className="flex size-14 items-center justify-center rounded-sm border-[1.5px] border-[var(--depot-yellow)] bg-[var(--depot-green)] text-[var(--depot-yellow)] transition-colors hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Bot className="size-6" aria-hidden="true" />
      </button>
    </div>
  );
}

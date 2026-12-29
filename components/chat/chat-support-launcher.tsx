"use client";

import dynamic from "next/dynamic";
import { useId, useState } from "react";
import { Bot, Loader2 } from "lucide-react";

type ChatSupportTriggerProps = {
  panelId?: string;
  onClick?: () => void;
  disabled?: boolean;
};

function ChatSupportTrigger({
  panelId,
  onClick,
  disabled = false,
}: ChatSupportTriggerProps) {
  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] right-4 z-50 lg:bottom-6 lg:right-6">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label="Open Mara Assistant"
        aria-expanded={false}
        aria-controls={panelId}
        aria-busy={disabled || undefined}
        className="flex size-14 items-center justify-center rounded-sm border-[1.5px] border-[var(--depot-yellow)] bg-[var(--depot-green)] text-[var(--depot-yellow)] transition-colors hover:bg-[var(--depot-green-raised)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)] focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-wait"
      >
        {disabled ? (
          <Loader2
            className="size-6 animate-spin motion-reduce:animate-none"
            aria-hidden="true"
          />
        ) : (
          <Bot className="size-6" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}

const DynamicChatSupport = dynamic(() => import("./chat-support"), {
  ssr: false,
  loading: () => <ChatSupportTrigger disabled />,
});

export default function ChatSupportLauncher() {
  const [hasOpened, setHasOpened] = useState(false);
  const panelId = useId();

  if (hasOpened) {
    return <DynamicChatSupport initialOpen={true} panelId={panelId} />;
  }

  return (
    <ChatSupportTrigger
      panelId={panelId}
      onClick={() => setHasOpened(true)}
    />
  );
}

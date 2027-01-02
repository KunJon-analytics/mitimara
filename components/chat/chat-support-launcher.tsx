"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Bot, Loader2 } from "lucide-react";

import { OPEN_MARA_EVENT } from "./events";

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
    <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] right-3 z-50 lg:bottom-6 lg:right-6">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label="Open Mara Assistant"
        aria-expanded={false}
        aria-controls={panelId}
        aria-busy={disabled || undefined}
        className="inline-flex size-12 items-center justify-center rounded-full border border-border bg-primary text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-wait sm:size-14"
      >
        {disabled ? (
          <Loader2
            className="size-5 animate-spin motion-reduce:animate-none sm:size-6"
            aria-hidden="true"
          />
        ) : (
          <Bot className="size-5 sm:size-6" aria-hidden="true" />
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
  const pathname = usePathname();
  const [hasOpened, setHasOpened] = useState(false);
  const panelId = useId();
  const isEmbed = pathname === "/embed" || pathname.startsWith("/embed/");

  useEffect(() => {
    if (isEmbed) return;

    const handleOpenMara = () => setHasOpened(true);
    window.addEventListener(OPEN_MARA_EVENT, handleOpenMara);
    return () => window.removeEventListener(OPEN_MARA_EVENT, handleOpenMara);
  }, [isEmbed]);

  if (isEmbed) {
    return null;
  }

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

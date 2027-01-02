"use client";

import { useMemo } from "react";
import { Code2, Copy } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

export function GroveEmbedSnippet({
  slug,
  baseUrl,
}: {
  slug: string;
  baseUrl: string;
}) {
  const embedUrl = `${baseUrl}/embed/groves/${slug}?theme=light`;
  const snippet = useMemo(
    () =>
      `<iframe src="${embedUrl}" title="MitiMara Grove impact ledger" width="100%" height="420" loading="lazy" style="border:0;border-radius:12px"></iframe>`,
    [embedUrl],
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(snippet);
      toast.success("Embed snippet copied");
    } catch {
      toast.error("Could not copy the embed snippet");
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div className="flex flex-col gap-1">
        <h2 className="flex items-center gap-2 font-serif text-2xl font-semibold tracking-tight text-foreground">
          <Code2 className="size-5 text-primary" aria-hidden="true" />
          Embed this Grove
        </h2>
        <p className="max-w-[62ch] text-sm leading-relaxed text-muted-foreground">
          Paste this iframe on a sponsor website or community page. The widget
          shows verified plantings, 90-day survival, and 1-year survival with no
          payment prompts and a link back to the full Grove ledger.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label
          htmlFor="grove-embed-snippet"
          className="text-xs font-medium text-muted-foreground"
        >
          iframe snippet
        </label>
        <Textarea
          id="grove-embed-snippet"
          readOnly
          value={snippet}
          rows={4}
          className="font-mono text-xs"
        />
        <div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => void handleCopy()}
          >
            <Copy className="size-4" aria-hidden="true" />
            Copy iframe snippet
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium text-muted-foreground">
          Live preview (light theme)
        </p>
        <div className="overflow-hidden rounded-xl border border-border bg-background">
          <iframe
            src={`/embed/groves/${slug}?theme=light`}
            title={`Live embed preview for ${slug}`}
            width="100%"
            height={420}
            loading="lazy"
            style={{ border: 0 }}
          />
        </div>
      </div>
    </Card>
  );
}

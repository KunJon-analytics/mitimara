"use client";

import { useMemo, useState } from "react";
import { Code2, Copy, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  SegmentedControl,
  SegmentedControlItem,
} from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";

type EmbedTheme = "light" | "dark";

export function GroveEmbedSnippet({
  slug,
  baseUrl,
  isPublic,
  isStaging,
}: {
  slug: string;
  baseUrl: string;
  isPublic: boolean;
  isStaging: boolean;
}) {
  const [theme, setTheme] = useState<EmbedTheme>("light");
  const embedUrl = `${baseUrl}/embed/groves/${slug}?theme=${theme}`;
  const snippet = useMemo(
    () =>
      `<iframe src="${embedUrl}" title="MitiMara Grove impact ledger" width="100%" height="420" loading="lazy" style="border:0;border-radius:12px"></iframe>`,
    [embedUrl],
  );

  if (!isPublic) {
    return (
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-col gap-1">
          <h2 className="flex items-center gap-2 font-serif text-2xl font-semibold tracking-tight text-foreground">
            <Code2 className="size-5 text-primary" aria-hidden="true" />
            Embed this Grove
          </h2>
        </div>
        <Empty className="border-solid bg-background">
          <EmptyHeader>
            <EmptyMedia variant="icon" aria-hidden="true">
              <Code2 />
            </EmptyMedia>
            <EmptyTitle as="h3">
              Embedding is unavailable for private Groves
            </EmptyTitle>
            <EmptyDescription>
              Switch this Grove to Public in Settings to enable the embed
              widget.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    );
  }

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

      {isStaging ? (
        <Alert variant="warning">
          <TriangleAlert className="size-4" aria-hidden="true" />
          <AlertTitle>Staging preview</AlertTitle>
          <AlertDescription className="text-xs leading-relaxed">
            Embeds generated on staging display a Testnet preview banner so
            nobody mistakes simulated data for Pi Mainnet impact.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-2">
        <p id="grove-embed-theme-label" className="text-xs font-medium text-muted-foreground">
          Widget theme
        </p>
        <SegmentedControl
          value={theme}
          onValueChange={(value) => {
            if (value === "light" || value === "dark") setTheme(value);
          }}
          aria-labelledby="grove-embed-theme-label"
        >
          <SegmentedControlItem value="light" className="min-h-11">
            Light
          </SegmentedControlItem>
          <SegmentedControlItem value="dark" className="min-h-11">
            Dark
          </SegmentedControlItem>
        </SegmentedControl>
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
          Live preview ({theme} theme)
        </p>
        <div className="min-h-[300px] overflow-hidden rounded-xl border border-border bg-background sm:min-h-[360px]">
          <iframe
            src={`/embed/groves/${slug}?theme=${theme}`}
            title={`Live embed preview for ${slug}`}
            className="block min-h-[300px] w-full sm:min-h-[360px]"
            loading="lazy"
            style={{ border: 0 }}
          />
        </div>
      </div>
    </Card>
  );
}

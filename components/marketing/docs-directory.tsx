"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";

export type DocsDirectoryItem = {
  slug: string;
  title: string;
  summary: string;
  category?: string;
  headings: { id: string; text: string; level: 2 | 3 }[];
};

export function DocsDirectory({ docs }: { docs: DocsDirectoryItem[] }) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();

  const filteredDocs = useMemo(() => {
    if (!normalizedQuery) return docs;
    return docs.filter((doc) => {
      const searchable = [
        doc.title,
        doc.summary,
        doc.category ?? "",
        ...doc.headings.map((heading) => heading.text),
      ]
        .join(" ")
        .toLowerCase();
      return searchable.includes(normalizedQuery);
    });
  }, [docs, normalizedQuery]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex max-w-md flex-col gap-2">
        <label
          htmlFor="docs-filter"
          className="text-sm font-medium text-foreground"
        >
          Filter docs
        </label>
        <InputGroup>
          <InputGroupAddon aria-hidden="true">
            <Search className="size-4" />
          </InputGroupAddon>
          <InputGroupInput
            id="docs-filter"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search topics, rules, or terms"
          />
        </InputGroup>
        <p className="text-xs text-muted-foreground tabular-nums">
          {normalizedQuery
            ? `${filteredDocs.length} of ${docs.length} docs`
            : `${docs.length} docs`}
        </p>
      </div>

      {filteredDocs.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
          <p>No docs match &ldquo;{query.trim()}&rdquo;.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQuery("")}
          >
            Clear filter
          </Button>
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-5 p-0">
          {filteredDocs.map((doc) => (
            <li key={doc.slug}>
              <Card className="flex flex-col justify-between gap-4 p-6">
                <div className="flex flex-col gap-2">
                  <h2 className="font-serif text-2xl font-semibold leading-tight tracking-tight text-foreground">
                    {doc.title}
                  </h2>
                  {doc.category ? (
                    <p className="text-xs font-medium text-muted-foreground">
                      {doc.category}
                    </p>
                  ) : null}
                  <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
                    {doc.summary}
                  </p>
                </div>
                <div>
                  <Link
                    href={`/docs/${doc.slug}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                  >
                    Read doc
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

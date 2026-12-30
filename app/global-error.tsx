"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";

import { reportError } from "@/actions/site/errors";

const fallbackCss = `
  :root {
    color-scheme: light dark;
  }
  body {
    margin: 0;
  }
  .ge-page {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.25rem;
    background: #f8f5ee;
    color: #1a1e1a;
    font-family: "Barlow", system-ui, -apple-system, sans-serif;
  }
  .ge-card {
    width: 100%;
    max-width: 32rem;
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
    padding: 2rem;
    border: 1px solid #e2ddd0;
    border-radius: 0.75rem;
    background: #ffffff;
    text-align: center;
  }
  .ge-title {
    margin: 0;
    font-family: "Source Serif 4", Georgia, "Times New Roman", serif;
    font-size: 1.5rem;
    font-weight: 600;
    letter-spacing: -0.025em;
    line-height: 1.15;
  }
  .ge-copy {
    margin: 0;
    font-size: 1rem;
    line-height: 1.65;
    color: #535c54;
  }
  .ge-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.75rem;
  }
  .ge-button {
    display: inline-flex;
    min-height: 2.75rem;
    align-items: center;
    justify-content: center;
    padding: 0.5rem 1.25rem;
    border: 1px solid transparent;
    border-radius: 0.5rem;
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
    text-decoration: none;
  }
  .ge-button-primary {
    background: #174b36;
    color: #faf8f2;
  }
  .ge-button-outline {
    border-color: #e2ddd0;
    background: transparent;
    color: #1a1e1a;
  }
  .ge-button:focus-visible,
  .ge-button:hover {
    opacity: 0.9;
  }
  @media (prefers-color-scheme: dark) {
    .ge-page {
      background: #101311;
      color: #f4f1ea;
    }
    .ge-card {
      border-color: #2b332e;
      background: #181d1a;
    }
    .ge-copy {
      color: #9da69e;
    }
    .ge-button-primary {
      background: #52d18a;
      color: #082114;
    }
    .ge-button-outline {
      border-color: #323c36;
      color: #f4f1ea;
    }
  }
`;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}): ReactNode {
  useEffect(() => {
    reportError(error);
  }, [error]);

  return (
    <html lang="en">
      <head>
        <style dangerouslySetInnerHTML={{ __html: fallbackCss }} />
      </head>
      <body>
        <main className="ge-page">
          <div className="ge-card">
            <h1 className="ge-title">Something went wrong</h1>
            <p className="ge-copy">
              We hit an unexpected error while loading this page. You can try
              again or return to the home page.
            </p>
            <div className="ge-actions">
              <button
                type="button"
                className="ge-button ge-button-primary"
                onClick={() => reset()}
              >
                Try again
              </button>
              <Link href="/" className="ge-button ge-button-outline">
                Return home
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}

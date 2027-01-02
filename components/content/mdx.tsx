/* eslint-disable  @typescript-eslint/no-explicit-any */

import Link from "next/link";
import Image from "next/image";
import { MDXRemote, MDXRemoteProps } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { ChevronDown } from "lucide-react";
import { resolveCodeHighlight } from "./code-highlight";
import React from "react";

import { siteConfig } from "@/config/site";
import { CUTOFF_VERIFICATIONS, treeLogicConfig } from "@/config/rules";
import {
  createUniqueHeadingId,
  slugifyHeading,
} from "@/lib/content/utils";
import ContactUs from "@/content/blog/snippets/contact-us.mdx";

const data = {
  siteName: siteConfig.name,
  CUTOFF_VERIFICATIONS,
  ...treeLogicConfig,
};

function Table({
  data: tableData,
  children,
  ...props
}: any) {
  if (tableData) {
    const headers = tableData.headers.map((header: any, index: any) => (
      <th key={index}>{header}</th>
    ));
    const rows = tableData.rows.map((row: any, index: any) => (
      <tr key={index}>
        {row.map((cell: any, cellIndex: any) => (
          <td key={cellIndex}>{cell}</td>
        ))}
      </tr>
    ));
    return (
      <div className="my-6 w-full overflow-x-auto">
        <table {...props}>
          <thead>
            <tr>{headers}</tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="my-6 w-full overflow-x-auto">
      <table {...props}>{children}</table>
    </div>
  );
}

function CustomLink(props: any) {
  const href = props.href;

  if (href.startsWith("/")) {
    return (
      <Link href={href} {...props}>
        {props.children}
      </Link>
    );
  }

  if (href.startsWith("#")) {
    return <a {...props} />;
  }

  return <a target="_blank" rel="noopener noreferrer" {...props} />;
}

function RoundedImage(props: any) {
  return (
    <Image
      alt={props.alt}
      className="rounded-lg border border-border"
      {...props}
    />
  );
}

function Code({ children, className, ...props }: any) {
  const { highlightedHtml, normalizedClassName } = resolveCodeHighlight(
    children,
    className,
  );

  if (highlightedHtml !== null) {
    return (
      <code
        className={normalizedClassName}
        dangerouslySetInnerHTML={{ __html: highlightedHtml }}
        {...props}
      />
    );
  }

  return (
    <code className={normalizedClassName} {...props}>
      {children}
    </code>
  );
}

function extractTextFromNode(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractTextFromNode).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractTextFromNode(node.props.children);
  }
  return "";
}

function TechnicalDetails({
  title = "Technical details",
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group my-6 rounded-lg border border-border bg-card px-4 py-3 text-foreground sm:px-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="mt-3 border-t border-border pt-4 [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
        {children}
      </div>
    </details>
  );
}

function createHeading(level: number, seen: Map<string, number>) {
  const Heading = ({ children, ...props }: any) => {
    const plainText = extractTextFromNode(children);
    const slug = createUniqueHeadingId(
      slugifyHeading(plainText) || "section",
      seen,
    );
    return React.createElement(
      `h${level}`,
      { id: slug, ...props },
      React.createElement("a", {
        href: `#${slug}`,
        key: `link-${slug}`,
        className: "anchor",
        "aria-hidden": true,
        tabIndex: -1,
      }),
      children,
    );
  };

  Heading.displayName = `Heading${level}`;

  return Heading;
}

const baseComponents = {
  Image: RoundedImage,
  a: CustomLink,
  code: Code,
  table: Table,
  Table,
  ContactUs,
  TechnicalDetails,
};

export function CustomMDX(props: MDXRemoteProps) {
  const seenHeadingSlugs = new Map<string, number>();
  const headingComponents = {
    h1: createHeading(1, seenHeadingSlugs),
    h2: createHeading(2, seenHeadingSlugs),
    h3: createHeading(3, seenHeadingSlugs),
    h4: createHeading(4, seenHeadingSlugs),
    h5: createHeading(5, seenHeadingSlugs),
    h6: createHeading(6, seenHeadingSlugs),
  };

  return (
    <MDXRemote
      {...props}
      // Safe only because callers load trusted local content/**/*.mdx files (dynamicParams = false).
      // Do not pass user-supplied MDX here while blockJS is disabled for {siteName} / rule interpolation.
      options={{
        scope: data,
        blockJS: false,
        blockDangerousJS: true,
        mdxOptions: { remarkPlugins: [remarkGfm] },
      }}
      components={{
        ...baseComponents,
        ...headingComponents,
        ...(props.components || {}),
      }}
    />
  );
}

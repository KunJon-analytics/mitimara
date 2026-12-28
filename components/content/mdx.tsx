/* eslint-disable  @typescript-eslint/no-explicit-any */

import Link from "next/link";
import Image from "next/image";
import { MDXRemote, MDXRemoteProps } from "next-mdx-remote/rsc";
import remarkGfm from "remark-gfm";
import { resolveCodeHighlight } from "./code-highlight";
import React from "react";

import { siteConfig } from "@/config/site";
import { CUTOFF_VERIFICATIONS, treeLogicConfig } from "@/config/rules";
import ContactUs from "@/content/blog/snippets/contact-us.mdx";

const data = {
  siteName: siteConfig.name,
  CUTOFF_VERIFICATIONS,
  ...treeLogicConfig,
};

function Table({ data }: any) {
  const headers = data.headers.map((header: any, index: any) => (
    <th key={index}>{header}</th>
  ));
  const rows = data.rows.map((row: any, index: any) => (
    <tr key={index}>
      {row.map((cell: any, cellIndex: any) => (
        <td key={cellIndex}>{cell}</td>
      ))}
    </tr>
  ));

  return (
    <table>
      <thead>
        <tr>{headers}</tr>
      </thead>
      <tbody>{rows}</tbody>
    </table>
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
      className="rounded-none border border-[var(--depot-green)]/25 dark:border-[#ffd200]/30"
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

function slugify(str: any) {
  return str
    .toString()
    .toLowerCase()
    .trim() // Remove whitespace from both ends of a string
    .replace(/\s+/g, "-") // Replace spaces with -
    .replace(/&/g, "-and-") // Replace & with 'and'
    .replace(/[^\w\-]+/g, "") // Remove all non-word characters except for -
    .replace(/\-\-+/g, "-"); // Replace multiple - with single -
}

function createHeading(level: any) {
  const Heading = ({ children }: any) => {
    const slug = slugify(children);
    return React.createElement(
      `h${level}`,
      { id: slug },
      [
        React.createElement("a", {
          href: `#${slug}`,
          key: `link-${slug}`,
          className: "anchor",
        }),
      ],
      children
    );
  };

  Heading.displayName = `Heading${level}`;

  return Heading;
}

const components = {
  h1: createHeading(1),
  h2: createHeading(2),
  h3: createHeading(3),
  h4: createHeading(4),
  h5: createHeading(5),
  h6: createHeading(6),
  Image: RoundedImage,
  a: CustomLink,
  code: Code,
  Table,
  ContactUs,
};

export function CustomMDX(props: MDXRemoteProps) {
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
      components={{ ...components, ...(props.components || {}) }}
    />
  );
}

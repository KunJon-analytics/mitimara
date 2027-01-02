import fs from "fs";
import path from "path";

type Metadata = {
  title: string;
  publishedAt: string;
  updatedAt?: string;
  summary: string;
  image?: string;
  order?: string;
  category?: string;
};

export type DocHeading = {
  id: string;
  text: string;
  level: 2 | 3;
};

function stripSurroundingQuotes(value: string): string {
  if (value.length < 2) return value;
  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
    return value.slice(1, -1);
  }
  return value;
}

export function parseFrontmatter(fileContent: string) {
  const normalized = fileContent.replace(/\r\n?/g, "\n");
  const frontmatterRegex = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
  const match = frontmatterRegex.exec(normalized);
  const frontMatterBlock = match![1] ?? "";
  const content = normalized.replace(frontmatterRegex, "").trim();
  const frontMatterLines = frontMatterBlock
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  const metadata: Partial<Metadata> = {};

  frontMatterLines.forEach((line) => {
    const colonIndex = line.indexOf(":");
    if (colonIndex === -1) return;
    const key = line.slice(0, colonIndex).trim();
    if (!key) return;
    const rawValue = line.slice(colonIndex + 1).trim();
    metadata[key as keyof Metadata] = stripSurroundingQuotes(rawValue);
  });

  return { metadata: metadata as Metadata, content };
}

function getMDXFiles(dir: string) {
  return fs.readdirSync(dir).filter((file) => path.extname(file) === ".mdx");
}

function readMDXFile(filePath: fs.PathOrFileDescriptor) {
  const rawContent = fs.readFileSync(filePath, "utf-8");
  return parseFrontmatter(rawContent);
}

function getMDXData(dir: string) {
  const mdxFiles = getMDXFiles(dir);
  return mdxFiles.map((file) => {
    const { metadata, content } = readMDXFile(path.join(dir, file));
    const slug = path.basename(file, path.extname(file));

    return {
      metadata,
      slug,
      content,
    };
  });
}

export function getBlogPosts() {
  return getMDXData(path.join(process.cwd(), "content", "blog"));
}

export function getContentPosts() {
  return getMDXData(path.join(process.cwd(), "content"));
}

export function getLegalPosts() {
  return getMDXData(path.join(process.cwd(), "content", "legal"));
}

export function getDocPosts() {
  return getMDXData(path.join(process.cwd(), "content", "docs")).sort(
    (a, b) =>
      Number(a.metadata.order ?? 999) - Number(b.metadata.order ?? 999) ||
      a.metadata.title.localeCompare(b.metadata.title),
  );
}

export function formatDate(date: string, includeRelative = false) {
  const currentDate = new Date();
  if (!date.includes("T")) {
    date = `${date}T00:00:00`;
  }
  const targetDate = new Date(date);

  const yearsAgo = currentDate.getFullYear() - targetDate.getFullYear();
  const monthsAgo = currentDate.getMonth() - targetDate.getMonth();
  const daysAgo = currentDate.getDate() - targetDate.getDate();

  let formattedDate = "";

  if (yearsAgo > 0) {
    formattedDate = `${yearsAgo}y ago`;
  } else if (monthsAgo > 0) {
    formattedDate = `${monthsAgo}mo ago`;
  } else if (daysAgo > 0) {
    formattedDate = `${daysAgo}d ago`;
  } else {
    formattedDate = "Today";
  }

  const fullDate = targetDate.toLocaleString("en-us", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  if (!includeRelative) {
    return fullDate;
  }

  return `${fullDate} (${formattedDate})`;
}

export function slugifyHeading(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/&/g, "-and-")
    .replace(/[^\w\-]+/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function createUniqueHeadingId(
  slug: string,
  seen: Map<string, number>,
): string {
  const count = seen.get(slug) ?? 0;
  const next = count + 1;
  seen.set(slug, next);
  return next === 1 ? slug : `${slug}-${next}`;
}

function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[^\w])\*([^*]+)\*/g, "$1$2")
    .replace(/(^|[^\w])_([^_]+)_/g, "$1$2")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractDocHeadings(markdown: string): DocHeading[] {
  const headings: DocHeading[] = [];
  const seen = new Map<string, number>();
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  let fenceChar: string | null = null;
  let fenceLength = 0;

  for (const line of lines) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1] ?? "";
      if (fenceChar === null) {
        fenceChar = marker[0] ?? null;
        fenceLength = marker.length;
        continue;
      }
      if (
        marker[0] === fenceChar &&
        marker.length >= fenceLength
      ) {
        fenceChar = null;
        fenceLength = 0;
      }
      continue;
    }

    if (fenceChar !== null) continue;

    const headingMatch = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!headingMatch) continue;

    const level = headingMatch[1]!.length as 2 | 3;
    const text = stripInlineMarkdown(headingMatch[2] ?? "");
    if (!text) continue;
    const baseSlug = slugifyHeading(text) || "section";
    const id = createUniqueHeadingId(baseSlug, seen);
    headings.push({ id, text, level });
  }

  return headings;
}

import Image from "next/image";
import Link from "next/link";

import { formatDate } from "@/lib/content/utils";

interface TimelineProps {
  title: string;
  description: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
}

export function Timeline({
  title,
  description,
  children,
  actions,
}: TimelineProps) {
  return (
    <div className="grid gap-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--depot-green)]/25 pb-6 dark:border-[#ffd200]/30">
        <div className="space-y-2">
          <h1 className="depot-display text-[clamp(2.4rem,7vw,4rem)] font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-yellow)]">
            {title}
          </h1>
          <p className="max-w-[58ch] text-sm text-[var(--depot-calico-muted)] dark:text-[var(--depot-prose-muted)] sm:text-base">
            {description}
          </p>
        </div>
        {actions ? <div>{actions}</div> : null}
      </div>

      <div className="divide-y divide-dashed divide-[#0e3a2e]/25 dark:divide-[#ffd200]/25">
        {children}
      </div>
    </div>
  );
}

interface ArticleProps {
  href: string;
  priority?: boolean;
  publishedAt: string;
  imageSrc: string;
  title: string;
  children?: React.ReactNode;
}

function Article({
  publishedAt,
  imageSrc,
  priority,
  title,
  children,
  href,
}: ArticleProps) {
  return (
    <article className="grid grid-cols-1 gap-6 py-8 first:pt-2 md:grid-cols-12 md:gap-8">
      <div className="md:col-span-5">
        <Link
          href={href}
          className="block overflow-hidden border border-[var(--depot-green)]/30 bg-[var(--depot-calico-band)] p-1.5 dark:border-[#ffd200]/35 dark:bg-[#09271f]"
        >
          <div className="relative aspect-video w-full overflow-hidden">
            <Image
              src={imageSrc}
              fill
              alt={title}
              sizes="(max-width: 768px) 100vw, 40vw"
              placeholder="blur"
              blurDataURL="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
              className="object-cover"
              quality={70}
              priority={priority}
            />
          </div>
        </Link>
      </div>

      <div className="flex flex-col justify-center gap-3 md:col-span-7">
        <time className="depot-label text-xs font-bold text-[var(--depot-green)] tabular-nums dark:text-[var(--depot-yellow)]">
          {formatDate(publishedAt)}
        </time>
        <h2 className="depot-display text-2xl font-extrabold text-[var(--depot-calico-ink)] dark:text-[var(--depot-prose-ink)] sm:text-3xl">
          <Link
            href={href}
            className="hover:underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--depot-yellow)]"
          >
            {title}
          </Link>
        </h2>
        {children}
      </div>
    </article>
  );
}

Timeline.Article = Article;

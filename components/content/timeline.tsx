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
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-serif text-[clamp(2.5rem,7vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.025em] text-foreground [text-wrap:balance]">
            {title}
          </h1>
          <p className="max-w-[58ch] text-sm leading-relaxed text-muted-foreground sm:text-base">
            {description}
          </p>
        </div>
        {actions ? <div>{actions}</div> : null}
      </div>

      <div className="flex flex-col divide-y divide-border">{children}</div>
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
          className="block overflow-hidden rounded-xl border border-border bg-secondary p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <div className="relative aspect-video w-full overflow-hidden rounded-lg">
            <Image
              src={imageSrc}
              fill
              alt={title}
              sizes="(max-width: 768px) 100vw, 40vw"
              placeholder="blur"
              blurDataURL="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mPgs9IDAADQAHcktf+LAAAAAElFTkSuQmCC"
              className="object-cover"
              quality={70}
              priority={priority}
            />
          </div>
        </Link>
      </div>

      <div className="flex flex-col justify-center gap-3 md:col-span-7">
        <time className="text-xs font-medium text-primary tabular-nums">
          {formatDate(publishedAt)}
        </time>
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          <Link
            href={href}
            className="underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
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

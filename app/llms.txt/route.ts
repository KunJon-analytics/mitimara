import { env } from "@/env.mjs";
import { getBlogPosts, getDocPosts } from "@/lib/content/utils";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";

export async function GET() {
  const posts = getBlogPosts()
    .sort(
      (a, b) =>
        new Date(b.metadata.publishedAt).getTime() -
        new Date(a.metadata.publishedAt).getTime(),
    )
    .map((post) => ({
      slug: post.slug,
      title: post.metadata.title,
      summary: post.metadata.summary,
    }));

  const docs = getDocPosts().map((doc) => ({
    slug: doc.slug,
    title: doc.metadata.title,
    summary: doc.metadata.summary,
  }));

  const body = buildLlmsTxt({
    baseUrl: env.NEXT_PUBLIC_APP_URL,
    posts,
    docs,
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}

import type { MetadataRoute } from "next";

import { env } from "@/env.mjs";
import {
  getBlogPosts,
  getContentPosts,
  getDocPosts,
  getLegalPosts,
} from "@/lib/content/utils";
import {
  getPublicGroveSitemapItems,
  getPublicTreeSitemapItems,
} from "@/lib/queries";

export const revalidate = 3600;

const normalizeOrigin = (url: string) => url.replace(/\/+$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = normalizeOrigin(env.NEXT_PUBLIC_APP_URL);
  const addPath = (path: string) => (path === "/" ? origin : `${origin}${path}`);

  const blogPosts = getBlogPosts();
  const blogs: MetadataRoute.Sitemap = blogPosts.map((post) => ({
    url: `${origin}/blog/${post.slug}`,
    lastModified: post.metadata.updatedAt ?? post.metadata.publishedAt,
  }));

  const legalPosts: MetadataRoute.Sitemap = getLegalPosts().map((post) => ({
    url: `${origin}/legal/${post.slug}`,
    lastModified: post.metadata.updatedAt ?? post.metadata.publishedAt,
  }));

  const contentPosts: MetadataRoute.Sitemap = getContentPosts().map((post) => ({
    url: `${origin}/${post.slug}`,
    lastModified: post.metadata.updatedAt ?? post.metadata.publishedAt,
  }));

  const docPosts: MetadataRoute.Sitemap = getDocPosts().map((doc) => ({
    url: `${origin}/docs/${doc.slug}`,
    lastModified: doc.metadata.updatedAt ?? doc.metadata.publishedAt,
  }));

  let publicTrees: Awaited<ReturnType<typeof getPublicTreeSitemapItems>> = [];
  try {
    publicTrees = await getPublicTreeSitemapItems(200);
  } catch (error) {
    console.error("SITEMAP_TREES_LOAD_ERROR", error);
  }
  const treeEntries: MetadataRoute.Sitemap = publicTrees.map((tree) => ({
    url: `${origin}/trees/${tree.id}`,
    lastModified: tree.updatedAt,
  }));

  let publicGroves: Awaited<ReturnType<typeof getPublicGroveSitemapItems>> = [];
  try {
    publicGroves = await getPublicGroveSitemapItems(200);
  } catch (error) {
    console.error("SITEMAP_GROVES_LOAD_ERROR", error);
  }
  const groveEntries: MetadataRoute.Sitemap = publicGroves.map((grove) => ({
    url: `${origin}/groves/${grove.slug}`,
    lastModified: grove.updatedAt,
  }));

  const latestBlogDate = blogPosts
    .map((post) => post.metadata.publishedAt)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];

  const latestTreeDate = publicTrees[0]?.updatedAt;

  const routes: MetadataRoute.Sitemap = [
    { url: addPath("/") },
    {
      url: addPath("/trees"),
      ...(latestTreeDate ? { lastModified: latestTreeDate } : {}),
    },
    { url: addPath("/donate") },
    { url: addPath("/groves") },
    { url: addPath("/revenue-pots") },
    {
      url: addPath("/blog"),
      ...(latestBlogDate ? { lastModified: latestBlogDate } : {}),
    },
    { url: addPath("/docs") },
  ];

  const byUrl = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const entry of [
    ...routes,
    ...contentPosts,
    ...blogs,
    ...docPosts,
    ...legalPosts,
    ...treeEntries,
    ...groveEntries,
  ]) {
    if (!byUrl.has(entry.url)) {
      byUrl.set(entry.url, entry);
    }
  }

  return Array.from(byUrl.values());
}

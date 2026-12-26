import type { MetadataRoute } from "next";

import { env } from "@/env.mjs";
import {
  getBlogPosts,
  getContentPosts,
  getLegalPosts,
} from "@/lib/content/utils";
import { getPublicTreeSitemapItems } from "@/lib/queries";

const normalizeOrigin = (url: string) => url.replace(/\/+$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = normalizeOrigin(env.NEXT_PUBLIC_APP_URL);
  const addPath = (path: string) => (path === "/" ? origin : `${origin}${path}`);

  const blogs: MetadataRoute.Sitemap = getBlogPosts().map((post) => ({
    url: `${origin}/blog/${post.slug}`,
    lastModified: post.metadata.publishedAt,
  }));

  const legalPosts: MetadataRoute.Sitemap = getLegalPosts().map((post) => ({
    url: `${origin}/legal/${post.slug}`,
    lastModified: post.metadata.publishedAt,
  }));

  const contentPosts: MetadataRoute.Sitemap = getContentPosts().map((post) => ({
    url: `${origin}/${post.slug}`,
    lastModified: post.metadata.publishedAt,
  }));

  const publicTrees = await getPublicTreeSitemapItems(200);
  const treeEntries: MetadataRoute.Sitemap = publicTrees.map((tree) => ({
    url: `${origin}/trees/${tree.id}`,
    lastModified: tree.updatedAt,
  }));

  const now = new Date();
  const routes: MetadataRoute.Sitemap = [
    "/",
    "/trees",
    "/donate",
    "/revenue-pots",
    "/blog",
    "/llms.txt",
  ].map((route) => ({
    url: addPath(route),
    lastModified: now,
  }));

  const byUrl = new Map<string, MetadataRoute.Sitemap[number]>();
  for (const entry of [
    ...routes,
    ...contentPosts,
    ...blogs,
    ...legalPosts,
    ...treeEntries,
  ]) {
    if (!byUrl.has(entry.url)) {
      byUrl.set(entry.url, entry);
    }
  }

  return Array.from(byUrl.values());
}

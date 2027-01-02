import { siteConfig } from "@/config/site";
import {
  resolvePublicGroveCenter,
  tryGetPublicLocation,
} from "@/lib/geo/h3";

export type BreadcrumbItem = {
  readonly name: string;
  readonly path: string;
};

export type TreeDetailJsonLdInput = {
  readonly id: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly createdAt: Date | string;
  readonly planterUsername: string;
  readonly statusLabel: string;
  readonly verificationCount: number;
  readonly imageUrl?: string;
  readonly isPublicExactPin?: boolean;
  readonly zoneCode?: string;
};

export type BlogPostingJsonLdInput = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly publishedAt: string;
  readonly updatedAt?: string;
  readonly image?: string;
};

export type DocArticleJsonLdInput = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly publishedAt: string;
  readonly updatedAt?: string;
  readonly image?: string;
  readonly category?: string;
};

export type GroveJsonLdMetrics = {
  readonly submittedTrees: number;
  readonly verifiedPlantings: number;
  readonly survived90Days: number;
  readonly survived365Days: number;
  readonly activeParticipants: number;
  readonly linkedBountiesCount: number;
  readonly rolloverBountiesCount: number;
  readonly h3CellCount: number;
};

export type GroveJsonLdInput = {
  readonly slug: string;
  readonly name: string;
  readonly orgName?: string | null;
  readonly description?: string | null;
  readonly plantingTarget: number;
  readonly centerLatitude?: number;
  readonly centerLongitude?: number;
  readonly h3Coverage?: readonly string[];
  readonly isPublicExactPin?: boolean;
  readonly metrics: GroveJsonLdMetrics;
};

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, "");
}

function toAbsoluteUrl(baseUrl: string, path: string): string {
  const base = normalizeBaseUrl(baseUrl);
  if (!path || path === "/") return base;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function buildBreadcrumbListNode(
  baseUrl: string,
  items: readonly BreadcrumbItem[],
) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: toAbsoluteUrl(baseUrl, item.path),
    })),
  };
}

export function buildBreadcrumbJsonLd(
  baseUrl: string,
  items: readonly BreadcrumbItem[],
) {
  return {
    "@context": "https://schema.org",
    ...buildBreadcrumbListNode(baseUrl, items),
  };
}

export function buildHomeJsonLd(baseUrl: string) {
  const origin = normalizeBaseUrl(baseUrl);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: siteConfig.name,
        url: origin,
        logo: `${origin}/logo-green.png`,
        sameAs: [
          siteConfig.links.twitter,
          siteConfig.links.github,
          siteConfig.links.telegram,
        ],
      },
      {
        "@type": "WebSite",
        name: siteConfig.name,
        url: origin,
        description: siteConfig.description,
      },
      {
        "@type": "SoftwareApplication",
        name: siteConfig.name,
        applicationCategory: "LifestyleApplication",
        operatingSystem: "Pi Browser, Web",
        url: origin,
        description: siteConfig.description,
        offers: {
          "@type": "Offer",
          price: "0",
          priceCurrency: "USD",
        },
      },
    ],
  };
}

export function buildTreesDirectoryJsonLd(baseUrl: string, treeCount: number) {
  const origin = normalizeBaseUrl(baseUrl);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `Live Trees Map | ${siteConfig.name}`,
        description:
          "Explore geotagged Trees planted and peer-verified on Pi Mainnet across the MitiMara network.",
        url: `${origin}/trees`,
        numberOfItems: treeCount,
      },
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Trees Map", path: "/trees" },
      ]),
    ],
  };
}

export function buildGrovesDirectoryJsonLd(
  baseUrl: string,
  groveCount?: number,
) {
  const origin = normalizeBaseUrl(baseUrl);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `Sponsor Groves | ${siteConfig.name}`,
        description:
          "Explore persistent sponsor Groves on Pi Mainnet: verified plantings, 90-day and 1-year survival counts, linked Local Bounties, and privacy-safe audit packs.",
        url: `${origin}/groves`,
        ...(typeof groveCount === "number"
          ? { numberOfItems: groveCount }
          : {}),
      },
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Sponsor Groves", path: "/groves" },
      ]),
    ],
  };
}

export function buildTreeDetailJsonLd(
  baseUrl: string,
  tree: TreeDetailJsonLdInput,
) {
  const origin = normalizeBaseUrl(baseUrl);
  const shortId = tree.id.slice(-6);
  const url = `${origin}/trees/${tree.id}`;
  const dateLabel =
    tree.createdAt instanceof Date
      ? tree.createdAt.toISOString().slice(0, 10)
      : String(tree.createdAt).slice(0, 10);

  const privacySuffix =
    tree.isPublicExactPin === false && tree.zoneCode
      ? ` Approximate privacy zone ${tree.zoneCode}.`
      : "";
  let latitude = tree.latitude;
  let longitude = tree.longitude;
  let hasCoordinates =
    Number.isFinite(latitude) && Number.isFinite(longitude);
  if (tree.isPublicExactPin === false) {
    const publicLocation = tryGetPublicLocation({
      latitude,
      longitude,
      isPublicExactPin: false,
    });
    if (publicLocation) {
      latitude = publicLocation.latitude;
      longitude = publicLocation.longitude;
      hasCoordinates = true;
    } else {
      hasCoordinates = false;
    }
  }
  const placeNode: Record<string, unknown> = {
    "@type": "Place",
    name: `Tree #${shortId}`,
    url,
    description: `${tree.statusLabel} Tree planted by @${tree.planterUsername} on ${dateLabel} with ${tree.verificationCount} Tree Verifications recorded on ${siteConfig.name} (Pi Mainnet).${privacySuffix}`,
    ...(hasCoordinates
      ? {
          geo: {
            "@type": "GeoCoordinates",
            latitude,
            longitude,
          },
        }
      : {}),
  };

  if (tree.imageUrl) {
    placeNode.image = tree.imageUrl;
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      placeNode,
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Trees Map", path: "/trees" },
        { name: `Tree #${shortId}`, path: `/trees/${tree.id}` },
      ]),
    ],
  };
}

export function buildGroveJsonLd(
  grove: GroveJsonLdInput,
  siteUrl: string,
) {
  const origin = normalizeBaseUrl(siteUrl);
  const url = `${origin}/groves/${grove.slug}`;
  const orgName = grove.orgName?.trim() || null;
  const description = [
    orgName ? `${orgName} — ` : "",
    grove.description ? `${grove.description} ` : "",
    `${grove.metrics.verifiedPlantings} verified plantings toward a ${grove.plantingTarget} tree target on ${siteConfig.name} (Pi Mainnet).`,
    "Privacy-safe verified reforestation ledger — not certified carbon credits and not legal land or tree ownership.",
  ]
    .join("")
    .trim();

  const publicCenter = resolvePublicGroveCenter({
    centerLatitude: grove.centerLatitude,
    centerLongitude: grove.centerLongitude,
    h3Coverage: grove.h3Coverage,
    isPublicExactPin: grove.isPublicExactPin,
  });
  const hasExactPublicCenter =
    publicCenter?.precision === "exact_public_pin";
  const hasApproximateH3Territory =
    publicCenter?.precision === "h3_res8_approximate";

  // Privacy-safe structured data: only Grove-level public fields, metrics,
  // and the Grove territory center are emitted. Unless the sponsor explicitly
  // opted into a public exact pin, no coordinate point is emitted at all —
  // only an approximate Res-8 H3 territory description. Tree coordinates,
  // Tree ids, and sponsor/planter Pi identifiers are never accepted here.
  const pageNode: Record<string, unknown> = {
    "@type": "CollectionPage",
    name: grove.name,
    url,
    description,
    additionalProperty: [
      {
        "@type": "PropertyValue",
        name: "Verified plantings",
        value: grove.metrics.verifiedPlantings,
      },
      {
        "@type": "PropertyValue",
        name: "90-day survivors",
        value: grove.metrics.survived90Days,
      },
      {
        "@type": "PropertyValue",
        name: "1-year matured Trees",
        value: grove.metrics.survived365Days,
      },
      {
        "@type": "PropertyValue",
        name: "Planting target",
        value: grove.plantingTarget,
      },
      {
        "@type": "PropertyValue",
        name: "Active participants",
        value: grove.metrics.activeParticipants,
      },
      {
        "@type": "PropertyValue",
        name: "Linked Local Bounties",
        value: grove.metrics.linkedBountiesCount,
      },
      {
        "@type": "PropertyValue",
        name: "H3 territory cells",
        value: grove.metrics.h3CellCount,
      },
    ],
  };

  if (orgName) {
    pageNode.publisher = {
      "@type": "Organization",
      name: orgName,
    };
  }

  if (hasExactPublicCenter && publicCenter) {
    pageNode.spatialCoverage = {
      "@type": "Place",
      name: `${grove.name} territory center`,
      geo: {
        "@type": "GeoCoordinates",
        latitude: publicCenter.latitude,
        longitude: publicCenter.longitude,
      },
    };
  } else if (hasApproximateH3Territory) {
    pageNode.spatialCoverage = {
      "@type": "Place",
      name: `${grove.name} approximate H3 Res-8 territory`,
      description: `Approximate territory defined by ${grove.metrics.h3CellCount} H3 resolution-8 cell${grove.metrics.h3CellCount === 1 ? "" : "s"}; exact Grove coordinates are withheld.`,
    };
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      pageNode,
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Sponsor Groves", path: "/groves" },
        { name: grove.name, path: `/groves/${grove.slug}` },
      ]),
    ],
  };
}

export function buildBlogPostingJsonLd(
  baseUrl: string,
  post: BlogPostingJsonLdInput,
) {
  const origin = normalizeBaseUrl(baseUrl);
  const url = `${origin}/blog/${post.slug}`;
  const imagePath = post.image
    ? post.image.startsWith("http")
      ? post.image
      : toAbsoluteUrl(origin, post.image)
    : `${origin}/assets/og/blog/default.png`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        headline: post.title,
        description: post.summary,
        datePublished: post.publishedAt,
        dateModified: post.updatedAt ?? post.publishedAt,
        url,
        image: imagePath,
        author: {
          "@type": "Organization",
          "@id": `${origin}/#organization`,
          name: siteConfig.name,
          url: origin,
        },
        publisher: {
          "@type": "Organization",
          "@id": `${origin}/#organization`,
          name: siteConfig.name,
          url: origin,
          logo: {
            "@type": "ImageObject",
            url: `${origin}/logo-green.png`,
            width: 640,
            height: 640,
          },
        },
      },
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Blog", path: "/blog" },
        { name: post.title, path: `/blog/${post.slug}` },
      ]),
    ],
  };
}

export function buildDocsDirectoryJsonLd(baseUrl: string, docCount: number) {
  const origin = normalizeBaseUrl(baseUrl);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        name: `Technical Documentation | ${siteConfig.name}`,
        description:
          "Exact verification, economy, bounty, policing, and Pi payment rules for MitiMara on Pi Mainnet.",
        url: `${origin}/docs`,
        numberOfItems: docCount,
      },
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
      ]),
    ],
  };
}

export function buildDocArticleJsonLd(
  baseUrl: string,
  doc: DocArticleJsonLdInput,
) {
  const origin = normalizeBaseUrl(baseUrl);
  const url = `${origin}/docs/${doc.slug}`;
  const imagePath = doc.image
    ? doc.image.startsWith("http")
      ? doc.image
      : toAbsoluteUrl(origin, doc.image)
    : `${origin}/assets/og/blog/default.png`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "TechArticle",
        headline: doc.title,
        description: doc.summary,
        datePublished: doc.publishedAt,
        dateModified: doc.updatedAt ?? doc.publishedAt,
        url,
        image: imagePath,
        ...(doc.category ? { articleSection: doc.category } : {}),
        author: {
          "@type": "Organization",
          "@id": `${origin}/#organization`,
          name: siteConfig.name,
          url: origin,
        },
        publisher: {
          "@type": "Organization",
          "@id": `${origin}/#organization`,
          name: siteConfig.name,
          url: origin,
          logo: {
            "@type": "ImageObject",
            url: `${origin}/logo-green.png`,
            width: 640,
            height: 640,
          },
        },
      },
      buildBreadcrumbListNode(origin, [
        { name: "Home", path: "/" },
        { name: "Docs", path: "/docs" },
        { name: doc.title, path: `/docs/${doc.slug}` },
      ]),
    ],
  };
}

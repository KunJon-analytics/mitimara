import { treeLogicConfig } from "@/config/rules";

export type PublicTreeMetaSummaryInput = Readonly<{
  title: string;
  planterUsername: string;
  verificationCount: number;
  latitude: number;
  longitude: number;
  isPublicExactPin: boolean;
  zoneCode: string;
  countryCode?: string | null;
  imageUrl?: string | null;
  maxVerifications?: number;
}>;

export type PublicTreeMetaSummary = Readonly<{
  description: string;
  ogImage: string;
}>;

export function buildPublicTreeMetaSummary(
  tree: PublicTreeMetaSummaryInput,
): PublicTreeMetaSummary {
  const maxVerifications =
    tree.maxVerifications ?? treeLogicConfig.maxNoOfTreeVerifications;
  const region = tree.countryCode?.trim().toUpperCase();
  const locationLabel = tree.isPublicExactPin
    ? `${tree.latitude.toFixed(4)}, ${tree.longitude.toFixed(4)}`
    : region
      ? `${region} · Approximate zone ${tree.zoneCode}`
      : `Approximate zone ${tree.zoneCode}`;
  const description = `Planted by @${tree.planterUsername} (${locationLabel}). ${tree.verificationCount} of ${maxVerifications} Tree Verifications recorded on MitiMara (Pi Mainnet).`;
  const imageQuery =
    tree.imageUrl && tree.imageUrl.startsWith("https://res.cloudinary.com/")
      ? `&image=${encodeURIComponent(tree.imageUrl)}`
      : "";
  const ogImage = `/api/og?title=${encodeURIComponent(tree.title)}&description=${encodeURIComponent(description)}${imageQuery}`;

  return { description, ogImage };
}

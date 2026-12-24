import Link from "next/link";

import { env } from "@/env.mjs";

const mainnetAnnouncements = [
  "🌱 MitiMara is now LIVE on mainnet! Plant trees, earn Pi, change the world. Learn more →",
  "🌍 Want to earn Pi while helping the planet? MitiMara is now on mainnet! Discover how →",
  "🚀 Just launched: Turn tree planting into real rewards with MitiMara on mainnet! See how it works →",
  "🌳 Join pioneers already planting trees and earning Pi on MitiMara — now live on mainnet! Learn more →",
  "🔥 Breaking: MitiMara launches on mainnet! Be among the first to plant, verify, and earn. Explore now →",
];

const introAnnouncements = [
  "🌱 MitiMara is now LIVE! Plant trees, earn Pi, change the world. Learn more →",
  "🌍 Want to earn Pi while helping the planet? Discover MitiMara today! Learn how →",
  "🚀 Just launched: Turn tree planting into real rewards with MitiMara! See how it works →",
  "🌳 Join the movement! Plant trees, earn rewards, build community with MitiMara. Learn more →",
  "🔥 Introducing MitiMara: The tree-planting platform that rewards your environmental impact. Explore now →",
];

function getIntroAnnouncement() {
  const selectedAnnouncement = env.NEXT_PUBLIC_PINET_URL.includes("testnet")
    ? introAnnouncements
    : mainnetAnnouncements;
  const randomElement =
    selectedAnnouncement[
      Math.floor(Math.random() * selectedAnnouncement.length)
    ];
  return randomElement;
}

export function SlidingBanner() {
  const announcement = getIntroAnnouncement();

  return (
    <div className="bg-green-100 p-4 rounded-lg shadow-md overflow-hidden h-16">
      <div className="relative h-full flex items-center">
        <div className="absolute animate-ticker whitespace-nowrap text-green-800">
          <Link className="hover:underline" href={"/blog/introducing-mitimara"}>
            {announcement}
          </Link>
        </div>
      </div>
    </div>
  );
}

export type Social = {
  title: string;
  href: string;
  icon: "telegram" | "twitter";
};

export const socialsConfig: Social[] = [
  {
    title: "Telegram",
    href: "/telegram",
    icon: "telegram",
  },
  {
    title: "X",
    href: "/twitter",
    icon: "twitter",
  },
];

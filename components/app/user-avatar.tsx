"use client";

import Avatar from "boring-avatars";

interface Props {
  userId: string;
  size: number;
}

const AVATAR_COLORS = [
  "hsl(var(--canopy))",
  "hsl(var(--pi))",
  "hsl(var(--primary))",
  "hsl(var(--background))",
  "hsl(var(--canopy-muted))",
];

const UserAvatar = ({ userId, size }: Props) => {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 overflow-hidden rounded-full"
    >
      <Avatar
        size={size}
        name={userId}
        variant="ring"
        colors={AVATAR_COLORS}
      />
    </span>
  );
};

export default UserAvatar;

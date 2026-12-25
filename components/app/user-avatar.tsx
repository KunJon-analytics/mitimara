"use client";

import Avatar from "boring-avatars";

interface Props {
  userId: string;
  size: number;
}

const AVATAR_COLORS = ["#0e3a2e", "#ffd200", "#144a3b", "#f2efe6", "#3a564c"];

const UserAvatar = ({ userId, size }: Props) => {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 overflow-hidden rounded-sm"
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

/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";

import { TITLE } from "@/app/shared-metadata";
import { BasicLayout } from "../_components/basic-layout";
import { resolveSafeOgImageUrl } from "../url-guard";
import { DEFAULT_URL, SIZE, calSemiBold } from "../utils";

export const runtime = "edge";

const IMAGE = "assets/og/blog/default.png";

export async function GET(req: Request) {
  const [calSemiBoldData] = await Promise.all([calSemiBold]);

  const { searchParams } = new URL(req.url);

  const rawTitle = searchParams.get("title")?.trim() || TITLE;
  const title = rawTitle.length > 88 ? `${rawTitle.slice(0, 85)}...` : rawTitle;
  const description = searchParams.get("description")?.trim() || undefined;
  const imageUrl = resolveSafeOgImageUrl(
    searchParams.get("image"),
    IMAGE,
    DEFAULT_URL,
  );

  return new ImageResponse(
    (
      <BasicLayout title={title} description={description}>
        <img
          alt=""
          style={{ objectFit: "cover", height: 320, width: "100%" }}
          tw="flex w-full"
          src={imageUrl}
        />
      </BasicLayout>
    ),
    {
      ...SIZE,
      fonts: [
        {
          name: "Cal",
          data: calSemiBoldData,
          style: "normal",
          weight: 600,
        },
      ],
    },
  );
}

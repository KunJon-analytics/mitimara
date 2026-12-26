/* eslint-disable @next/next/no-img-element */
import { ImageResponse } from "next/og";

import { TITLE } from "@/app/shared-metadata";
import { BasicLayout } from "../_components/basic-layout";
import { SIZE, getCalSemiBold, loadOgImageSrc } from "../utils";

const IMAGE = "assets/og/blog/default.png";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const [calSemiBoldData, imageSrc] = await Promise.all([
    getCalSemiBold(),
    loadOgImageSrc(searchParams.get("image"), IMAGE),
  ]);

  const rawTitle = searchParams.get("title")?.trim() || TITLE;
  const title = rawTitle.length > 88 ? `${rawTitle.slice(0, 85)}...` : rawTitle;
  const description = searchParams.get("description")?.trim() || undefined;

  return new ImageResponse(
    (
      <BasicLayout title={title} description={description}>
        {imageSrc ? (
          <img
            alt=""
            style={{ objectFit: "cover", height: 320, width: "100%" }}
            tw="flex w-full"
            src={imageSrc}
          />
        ) : null}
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

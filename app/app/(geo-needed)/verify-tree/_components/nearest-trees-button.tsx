"use client";

import Link from "next/link";
import { createSerializer, type inferParserType } from "nuqs";

import { Button, type ButtonProps } from "@/components/ui/button";
import {
  searchParamsParsers,
  searchParamsUrlKeys,
} from "../../trees/searchParams";

type NearestTreesButtonProps = {
  searchParams: Partial<inferParserType<typeof searchParamsParsers>>;
  buttontext: string;
  hrefBase?: string;
};

const NearestTreesButton = ({
  searchParams,
  buttontext,
  hrefBase = "/app/trees",
  ...props
}: NearestTreesButtonProps & ButtonProps) => {
  const serialize = createSerializer(searchParamsParsers, {
    urlKeys: searchParamsUrlKeys,
  });
  const href = serialize(hrefBase, searchParams);

  return (
    <Button {...props} asChild>
      <Link href={href}>
        <span className="inline-flex items-center justify-center gap-2">
          {buttontext}
        </span>
      </Link>
    </Button>
  );
};

export default NearestTreesButton;

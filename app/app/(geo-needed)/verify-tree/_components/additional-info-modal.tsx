"use client";

import { Info } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Credenza,
  CredenzaBody,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import type { NearbyTreeReturnType } from "@/lib/validations/tree";

type AdditionalInfoModalProps = {
  nearbyTree: NearbyTreeReturnType;
};

export function AdditionalInfoModal({ nearbyTree }: AdditionalInfoModalProps) {
  if (!nearbyTree) {
    return null;
  }

  return (
    <Credenza>
      <CredenzaTrigger asChild>
        <Button type="button" variant="outline" size="sm">
          <Info className="h-4 w-4" aria-hidden="true" />
          Additional Notes
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Additional Notes</CredenzaTitle>
          <CredenzaDescription>
            Notes shared by the planter for this tree.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
            {nearbyTree.additionalInfo?.trim()
              ? nearbyTree.additionalInfo
              : "No additional notes provided by the planter."}
          </p>
        </CredenzaBody>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button type="button" variant="outline">
              Close
            </Button>
          </CredenzaClose>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
}

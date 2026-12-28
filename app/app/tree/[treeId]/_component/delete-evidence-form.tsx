"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteTreeEvidence } from "@/actions/tree/delete-evidence";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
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
import { deleteEvidenceSchema } from "@/lib/validations/tree";

type DeleteEvidenceFormProps = { evidenceId: string };

const DeleteEvidenceForm = ({ evidenceId }: DeleteEvidenceFormProps) => {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const { accessToken } = useCurrentSession();

  function handleDelete() {
    if (!accessToken) {
      toast.error("Sign in as the planter to remove Tree Evidence.");
      return;
    }

    const parsed = deleteEvidenceSchema.safeParse({
      accessToken,
      evidenceId,
    });
    if (!parsed.success) {
      toast.error("Unable to remove Tree Evidence.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await deleteTreeEvidence(parsed.data);

        if (result.success) {
          toast.success("Tree Evidence removed");
          setIsOpen(false);
          router.refresh();
        } else {
          toast.error(result.error || "Unable to remove Tree Evidence");
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  if (!accessToken) {
    return null;
  }

  return (
    <Credenza open={isOpen} onOpenChange={setIsOpen}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-11"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Remove
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Remove Tree Evidence?</CredenzaTitle>
          <CredenzaDescription>
            This permanently removes this Tree Evidence item. This action cannot
            be undone.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaBody>
          <p className="text-sm leading-relaxed text-muted-foreground">
            You can add another Tree Evidence item later while this Tree is
            still editable.
          </p>
        </CredenzaBody>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button type="button" variant="outline" className="min-h-11">
              Cancel
            </Button>
          </CredenzaClose>
          <Button
            type="button"
            disabled={isPending}
            variant="destructive"
            className="min-h-11"
            onClick={handleDelete}
          >
            {isPending ? <LoadingAnimation /> : "Remove Tree Evidence"}
          </Button>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default DeleteEvidenceForm;

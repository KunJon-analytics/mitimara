"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { deleteBountyHunt } from "@/actions/local-bounty/delete-bounty";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Button, ButtonProps } from "@/components/ui/button";
import {
  Credenza,
  CredenzaClose,
  CredenzaContent,
  CredenzaDescription,
  CredenzaFooter,
  CredenzaHeader,
  CredenzaTitle,
  CredenzaTrigger,
} from "@/components/ui/credenza";
import { cn } from "@/lib/utils";

type DeleteBountyProps = ButtonProps & {
  bountyId: string;
};

const DeleteBountyModal = ({
  className,
  bountyId,
  ...props
}: DeleteBountyProps) => {
  const [open, setOpen] = useState(false);
  const { accessToken, session } = useCurrentSession();
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  function deleteBounty() {
    startTransition(async () => {
      try {
        const response = await deleteBountyHunt({ accessToken, id: bountyId });

        if (response.success) {
          toast.success("Local Bounty deleted");
          setOpen(false);
          router.push(`/app/local-bounty/creator/${session.id}`);
        } else {
          toast.error(response.error);
        }
      } catch (error) {
        toast.error("Network error. Please try again.");
        console.error("Failed to delete Local Bounty:", error);
      }
    });
  }

  return (
    <Credenza open={open} onOpenChange={setOpen}>
      <CredenzaTrigger asChild>
        <Button
          type="button"
          className={cn("min-h-11 w-full sm:w-auto", className)}
          {...props}
          variant="destructive"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Delete Draft
        </Button>
      </CredenzaTrigger>
      <CredenzaContent>
        <CredenzaHeader>
          <CredenzaTitle>Delete Local Bounty Draft</CredenzaTitle>
          <CredenzaDescription>
            Delete this draft Local Bounty? This action cannot be undone and
            permanently removes the draft.
          </CredenzaDescription>
        </CredenzaHeader>
        <CredenzaFooter>
          <CredenzaClose asChild>
            <Button type="button" variant="outline">
              Cancel
            </Button>
          </CredenzaClose>
          <Button
            type="button"
            onClick={deleteBounty}
            disabled={isPending}
            variant="destructive"
          >
            {isPending ? <LoadingAnimation /> : "Delete Draft"}
          </Button>
        </CredenzaFooter>
      </CredenzaContent>
    </Credenza>
  );
};

export default DeleteBountyModal;

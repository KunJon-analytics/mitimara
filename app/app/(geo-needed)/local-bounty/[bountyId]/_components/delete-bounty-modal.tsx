"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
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
import { localBountyLogicConfig } from "@/config/rules";
import { cn } from "@/lib/utils";

type DeleteBountyProps = ButtonProps & {
  bountyId: string;
};

const DeleteBountyModal = ({
  className,
  bountyId,
  disabled,
  ...props
}: DeleteBountyProps) => {
  const [open, setOpen] = useState(false);
  const { accessToken, session } = useCurrentSession();
  const [isPending, startTransition] = useTransition();
  const queryClient = useQueryClient();
  const router = useRouter();

  function deleteBounty() {
    if (disabled) return;
    startTransition(async () => {
      try {
        const response = await deleteBountyHunt({ accessToken, id: bountyId });

        if (response.success) {
          toast.success("Local Bounty deleted", {
            description: `${localBountyLogicConfig.minCreatorPoints} Ecosystem Points creation stake refunded.`,
          });
          queryClient.invalidateQueries({
            queryKey: ["profile", session.id],
          });
          queryClient.invalidateQueries({
            queryKey: ["epoch-rewards", session.id],
          });
          queryClient.invalidateQueries({
            queryKey: ["my-bounty-drafts", session.id],
          });
          queryClient.invalidateQueries({
            queryKey: ["bounty-draft", bountyId, session.id],
          });
          setOpen(false);
          router.push(`/app/local-bounty/creator/${session.id}`);
        } else {
          toast.error(response.error);
        }
      } catch {
        toast.error("Network error. Please try again.");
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
          disabled={disabled}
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
            permanently removes the draft. Deleting an unfunded draft refunds
            the{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {localBountyLogicConfig.minCreatorPoints} Ecosystem Points
            </span>{" "}
            creation stake.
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
            disabled={isPending || disabled}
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

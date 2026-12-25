"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pen } from "lucide-react";
import { toast } from "sonner";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";

import { editTreeInfo } from "@/actions/tree/edit-tree-info";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormMessage,
} from "@/components/ui/form";
import { Textarea } from "@/components/ui/textarea";
import { editTreeInfoSchema, EditTreeInfoSchema } from "@/lib/validations/tree";

type EditableAdditionalInfoProps = {
  initialInfo: string;
  treeId: string;
  planterId: string;
  verificationStarted: boolean;
};

const MAX_ADDITIONAL_INFO_LENGTH = 200;

export function AdditionalInfo({
  initialInfo,
  planterId,
  treeId,
  verificationStarted,
}: EditableAdditionalInfoProps) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const { accessToken, session } = useCurrentSession();
  const [isPending, startTransition] = useTransition();

  const isPlanter = session.isLoggedIn && session.id === planterId;
  const isAuthorized = isPlanter && !verificationStarted;

  const form = useForm<EditTreeInfoSchema>({
    resolver: zodResolver(editTreeInfoSchema),
    defaultValues: {
      accessToken,
      additionalInfo: initialInfo,
      treeId,
    },
  });

  useEffect(() => {
    if (accessToken) {
      form.setValue("accessToken", accessToken);
    }
  }, [accessToken, form]);

  function startEditing() {
    form.reset({
      accessToken,
      additionalInfo: initialInfo,
      treeId,
    });
    setIsEditing(true);
  }

  function handleSave(values: EditTreeInfoSchema) {
    if (!accessToken) {
      toast.error("Sign in as the planter to edit notes.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await editTreeInfo({
          accessToken,
          treeId,
          additionalInfo: values.additionalInfo,
        });

        if (result.success) {
          toast.success("Tree notes updated");
          setIsEditing(false);
          router.refresh();
        } else {
          toast.error(result.error || "Unable to update Tree notes");
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  const additionalInfoValue = useWatch({
    control: form.control,
    name: "additionalInfo",
  });
  const currentLength =
    additionalInfoValue?.length ?? initialInfo.length;

  return (
    <div className="space-y-2.5 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
          Additional Notes
        </h3>
        {isAuthorized && !isEditing ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-9"
            onClick={startEditing}
          >
            <Pen className="h-4 w-4" aria-hidden="true" />
            Edit Notes
          </Button>
        ) : null}
      </div>

      {isEditing ? (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSave)} className="space-y-3">
            <FormField
              control={form.control}
              name="additionalInfo"
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Textarea
                      disabled={isPending}
                      maxLength={MAX_ADDITIONAL_INFO_LENGTH}
                      className="min-h-24"
                      placeholder="Share any details that help nearby Users verify this Tree."
                      {...field}
                    />
                  </FormControl>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <FormDescription>
                      Any details that help nearby Users during Tree
                      Verification.
                    </FormDescription>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {currentLength}/{MAX_ADDITIONAL_INFO_LENGTH}
                    </span>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => setIsEditing(false)}
                className="min-h-11 w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending || !accessToken}
                className="min-h-11 w-full sm:w-auto"
              >
                {isPending ? <LoadingAnimation /> : "Save Notes"}
              </Button>
            </div>
          </form>
        </Form>
      ) : (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
          {initialInfo.trim() || (
            <span className="text-muted-foreground">
              No Additional Notes for this Tree.
            </span>
          )}
        </p>
      )}
    </div>
  );
}

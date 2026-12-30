"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { addTreeEvidence } from "@/actions/tree/add-evidence";
import { LoadingAnimation } from "@/components/common/loading-animation";
import useCurrentSession from "@/components/providers/session-provider";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  treeEvidenceSchema,
  TreeEvidenceSchema,
} from "@/lib/validations/tree";

type AddVideoEvidenceFormProps = { treeId: string };

const AddVideoEvidenceForm = ({ treeId }: AddVideoEvidenceFormProps) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { accessToken } = useCurrentSession();

  const form = useForm<TreeEvidenceSchema>({
    resolver: zodResolver(treeEvidenceSchema),
    defaultValues: {
      accessToken,
      treeId,
      type: "VIDEO",
      url: "",
    },
  });

  useEffect(() => {
    if (accessToken) {
      form.setValue("accessToken", accessToken);
    }
  }, [accessToken, form]);

  function onSubmit(values: TreeEvidenceSchema) {
    if (!accessToken) {
      toast.error("Sign in as the planter to add Tree Evidence.");
      return;
    }

    startTransition(async () => {
      try {
        const result = await addTreeEvidence({
          ...values,
          accessToken,
        });

        if (result.success) {
          toast.success("Tree Evidence added");
          form.resetField("url");
          router.refresh();
        } else {
          toast.error(result.error || "Unable to add Tree Evidence");
        }
      } catch {
        toast.error("Network error. Please try again.");
      }
    });
  }

  if (!accessToken) {
    return (
      <div className="flex flex-col rounded-xl border border-dashed border-border bg-muted/40 p-4 gap-2">
        <h3 className="font-sans text-base font-bold leading-none tracking-[-0.01em] text-foreground">
          Add YouTube Video
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Sign in as the planter to attach a YouTube video of this Tree.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="font-sans text-base font-bold leading-none tracking-[-0.01em] text-foreground">
          Add YouTube Video
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The video should show the Tree, its Tree Code, and a nearby landmark.
        </p>
      </div>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col gap-4">
          <FormField
            control={form.control}
            name="url"
            render={({ field }) => (
              <FormItem>
                <FormLabel>YouTube Video URL</FormLabel>
                <FormControl>
                  <Input
                    placeholder="https://www.youtube.com/watch?v=LXb3EKWsInQ"
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  Only YouTube links are supported.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button
            type="submit"
            className="min-h-11 w-full sm:w-auto"
            disabled={isPending}
          >
            {isPending ? <LoadingAnimation /> : "Add YouTube Video"}
          </Button>
        </form>
      </Form>
    </div>
  );
};

export default AddVideoEvidenceForm;

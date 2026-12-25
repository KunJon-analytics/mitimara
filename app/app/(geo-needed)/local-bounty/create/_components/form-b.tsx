"use client";

import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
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
import { Textarea } from "@/components/ui/textarea";
import { localBountyLogicConfig } from "@/config/rules";
import { formBSchema } from "@/lib/validations/local-bounty/create";
import { zodFormResolver } from "@/lib/zod-form-resolver";
import useBountyForm from "./bounty-form-context";

const TITLE_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 200;

export function FormB() {
  const { formState, setFormState, setFormStep } = useBountyForm();
  const { description, endDate, startDate, title, totalBounty } = formState;

  const form = useForm<z.infer<typeof formBSchema>>({
    resolver: zodFormResolver(formBSchema),
    defaultValues: { description, endDate, startDate, title, totalBounty },
  });

  const titleValue =
    useWatch({ control: form.control, name: "title" }) ?? "";
  const descriptionValue =
    useWatch({ control: form.control, name: "description" }) ?? "";

  function onSubmit(values: z.infer<typeof formBSchema>) {
    setFormState((prevState) => {
      return { ...prevState, ...values };
    });
    setFormStep("summary");
  }

  const feePercent = Math.round(localBountyLogicConfig.tax * 100);

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between gap-2">
                <FormLabel>Title</FormLabel>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {titleValue.length}/{TITLE_MAX_LENGTH}
                </span>
              </div>
              <FormControl>
                <Input maxLength={TITLE_MAX_LENGTH} {...field} />
              </FormControl>
              <FormDescription>
                Give this Local Bounty a clear title.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <div className="flex items-center justify-between gap-2">
                <FormLabel>Description</FormLabel>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {descriptionValue.length}/{DESCRIPTION_MAX_LENGTH}
                </span>
              </div>
              <FormControl>
                <Textarea
                  maxLength={DESCRIPTION_MAX_LENGTH}
                  className="min-h-24"
                  {...field}
                />
              </FormControl>
              <FormDescription>
                Describe the Local Bounty, its rules, and how participants earn
                a share of the Pi pool.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="startDate"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>Start Date</FormLabel>
                <FormControl>
                  <DatePicker date={field.value} setDate={field.onChange} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="endDate"
            render={({ field }) => (
              <FormItem className="flex flex-col">
                <FormLabel>End Date</FormLabel>
                <FormControl>
                  <DatePicker date={field.value} setDate={field.onChange} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="totalBounty"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Total Bounty (π)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  min={1}
                  step="any"
                  {...field}
                  onChange={(e) => {
                    const parsedValue = Number.parseFloat(e.target.value);
                    const value = Number.isNaN(parsedValue) ? 0 : parsedValue;

                    field.onChange(value);
                  }}
                />
              </FormControl>
              <FormDescription>
                Set the Pi pool for this Local Bounty. A {feePercent}% platform
                fee applies when it is activated.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => setFormStep("location")}
            className="min-h-11 w-full sm:w-auto"
          >
            Back
          </Button>
          <Button type="submit" className="min-h-11 w-full sm:w-auto">
            Next
          </Button>
        </div>
      </form>
    </Form>
  );
}

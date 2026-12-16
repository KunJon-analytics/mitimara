import { zodResolver } from "@hookform/resolvers/zod";
import type { FieldValues, Resolver } from "react-hook-form";
import type { z, ZodType } from "zod";

/**
 * `zodResolver` typed against a schema's parsed output.
 *
 * Zod 4 types the input of `z.coerce.*` fields as `unknown`, while the parsed
 * output is the real field type. `useForm` expects the resolver's input to
 * match its field values, so pairing it with `zodResolver` directly no longer
 * type-checks. Runtime behavior is unchanged: the resolver receives the raw
 * form input and returns the parsed output, so we type it against the output.
 */
export function zodFormResolver<TSchema extends ZodType<FieldValues>>(
  schema: TSchema
): Resolver<z.output<TSchema>> {
  return zodResolver(
    schema as unknown as ZodType<z.output<TSchema>, FieldValues>
  ) as unknown as Resolver<z.output<TSchema>>;
}

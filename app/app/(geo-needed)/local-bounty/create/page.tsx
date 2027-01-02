import { BountyFormProvider } from "./_components/bounty-form-context";
import { CreateBountyForm } from "./_components/create-bounty-form";

type CreateBountyPageProps = {
  searchParams: Promise<{ groveId?: string | string[] }>;
};

export default async function CreateBountyPage({
  searchParams,
}: CreateBountyPageProps) {
  const params = await searchParams;
  const rawGroveId = params.groveId;
  const groveId =
    typeof rawGroveId === "string" && rawGroveId.trim().length > 0
      ? rawGroveId.trim()
      : undefined;

  return (
    <BountyFormProvider initialGroveId={groveId ?? null}>
      <div className="mx-auto w-full max-w-2xl">
        <CreateBountyForm groveId={groveId} />
      </div>
    </BountyFormProvider>
  );
}

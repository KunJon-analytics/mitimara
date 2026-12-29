import { RecommendedTreeDetailShell } from "./_components/recommended-tree-detail-shell";

export default async function RecommendedTreePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <RecommendedTreeDetailShell id={id} />;
}

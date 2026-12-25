import { PageHeader } from "@/components/app/operate-primitives";
import MyTrees from "./_components/my-trees";

export default function MyTreesPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="My Trees"
        description="Track the Trees you planted, add Tree Evidence, and contest verdicts once a Tree matures."
      />
      <MyTrees />
    </div>
  );
}

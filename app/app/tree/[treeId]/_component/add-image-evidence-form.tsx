import CloudinaryButton from "./cloudinary-button";

type AddImageEvidenceFormProps = {
  treeId: string;
  milestoneId?: string;
};

const AddImageEvidenceForm = ({
  treeId,
  milestoneId,
}: AddImageEvidenceFormProps) => {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-background p-4 gap-3">
      <div className="flex flex-col gap-1">
        <h3 className="font-sans text-base font-bold leading-none tracking-[-0.01em] text-foreground">
          Add Photo
        </h3>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Capture the Tree, its Tree Code, and a nearby landmark with your live
          camera. JPG, PNG, or WebP up to 8 MB.
        </p>
      </div>
      <CloudinaryButton treeId={treeId} milestoneId={milestoneId} />
    </div>
  );
};

export default AddImageEvidenceForm;

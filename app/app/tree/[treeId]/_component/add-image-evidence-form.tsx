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
    <div className="space-y-3 rounded-sm border border-border bg-background p-4">
      <div className="space-y-1">
        <h3 className="font-display text-base font-bold uppercase leading-none tracking-[-0.01em] text-foreground">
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

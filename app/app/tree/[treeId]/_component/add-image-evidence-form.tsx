import { Mountain } from "lucide-react";

import CloudinaryButton from "./cloudinary-button";

type AddImageEvidenceFormProps = {
  treeId: string;
  milestoneId?: string;
  requiresLandmarkPhoto?: boolean;
};

const AddImageEvidenceForm = ({
  treeId,
  milestoneId,
  requiresLandmarkPhoto = false,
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
        {requiresLandmarkPhoto ? (
          <div className="flex items-start gap-2 rounded-lg border border-info/40 bg-info/10 p-2.5 text-xs leading-relaxed text-info">
            <Mountain className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              This area has few nearby checkers. Add up to 2 photos: a close-up
              of the sapling and a separate wide-angle photo showing the tree
              and a nearby landmark.
            </span>
          </div>
        ) : null}
      </div>
      {requiresLandmarkPhoto ? (
        <>
          <CloudinaryButton
            treeId={treeId}
            milestoneId={milestoneId}
            label="Add Close-Up Photo"
          />
          <CloudinaryButton
            treeId={treeId}
            milestoneId={milestoneId}
            isLandmarkPhoto
            label="Add Wide-Angle Landmark Photo"
          />
        </>
      ) : (
        <CloudinaryButton treeId={treeId} milestoneId={milestoneId} />
      )}
    </div>
  );
};

export default AddImageEvidenceForm;

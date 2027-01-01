import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import AddImageEvidenceForm from "./add-image-evidence-form";
import AddVideoEvidenceForm from "./add-video-evidence-form";

type AddEvidenceTabsProps = {
  treeId: string;
  milestoneId?: string;
  showPhotoTab?: boolean;
  photoOnly?: boolean;
  requiresLandmarkPhoto?: boolean;
};

const AddEvidenceTabs = ({
  treeId,
  milestoneId,
  showPhotoTab = true,
  photoOnly = false,
  requiresLandmarkPhoto = false,
}: AddEvidenceTabsProps) => {
  if (photoOnly) {
    return (
      <Tabs defaultValue="add-image" className="flex flex-col gap-3">
        <TabsList className="grid h-auto w-full grid-cols-1 gap-1 p-1">
          <TabsTrigger value="add-image" className="min-h-11 rounded-lg">
            Re-upload Photo (Free)
          </TabsTrigger>
        </TabsList>
        <TabsContent value="add-image" className="mt-0">
          <AddImageEvidenceForm
            treeId={treeId}
            milestoneId={milestoneId}
            requiresLandmarkPhoto={requiresLandmarkPhoto}
          />
        </TabsContent>
      </Tabs>
    );
  }

  if (!showPhotoTab) {
    return (
      <Tabs defaultValue="add-video" className="flex flex-col gap-3">
        <TabsList className="grid h-auto w-full grid-cols-1 gap-1 p-1">
          <TabsTrigger value="add-video" className="min-h-11 rounded-lg">
            Add YouTube Video
          </TabsTrigger>
        </TabsList>
        <TabsContent value="add-video" className="mt-0">
          <AddVideoEvidenceForm treeId={treeId} />
        </TabsContent>
      </Tabs>
    );
  }

  return (
    <Tabs defaultValue="add-image" className="flex flex-col gap-3">
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1 p-1">
        <TabsTrigger value="add-image" className="min-h-11 rounded-lg">
          Add Photo
        </TabsTrigger>
        <TabsTrigger value="add-video" className="min-h-11 rounded-lg">
          Add YouTube Video
        </TabsTrigger>
      </TabsList>
      <TabsContent value="add-image" className="mt-0">
        <AddImageEvidenceForm
          treeId={treeId}
          milestoneId={milestoneId}
          requiresLandmarkPhoto={requiresLandmarkPhoto}
        />
      </TabsContent>
      <TabsContent value="add-video" className="mt-0">
        <AddVideoEvidenceForm treeId={treeId} />
      </TabsContent>
    </Tabs>
  );
};

export default AddEvidenceTabs;

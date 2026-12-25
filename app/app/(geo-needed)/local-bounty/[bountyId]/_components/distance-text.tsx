import { isWithinEvent, WithinEventParams } from "@/lib/local-bounty/utils";

const DistanceText = (props: { params: WithinEventParams }) => {
  const data = isWithinEvent(props.params);
  const text = data.withinEvent
    ? "You are within the bounty location. Join the Local Bounty now and start planting or verifying trees to earn Pi tokens."
    : `You are ${data.distanceFromEvent} km away from the bounty location. Move closer to participate in the Local Bounty and earn Pi tokens.`;

  return <p className="text-xs text-muted-foreground">{text}</p>;
};

export default DistanceText;

import type { LayerProps } from "react-map-gl/maplibre";

export const CLUSTERS_LAYER: LayerProps = {
  id: "trees-clusters",
  type: "circle",
  filter: ["has", "point_count"],
  paint: {
    "circle-color": "#153E2D",
    "circle-stroke-color": "#EAB84B",
    "circle-stroke-width": 2,
    "circle-radius": ["step", ["get", "point_count"], 16, 10, 20, 50, 25],
  },
};

export const CLUSTER_COUNT_LAYER: LayerProps = {
  id: "trees-cluster-count",
  type: "symbol",
  filter: ["has", "point_count"],
  layout: {
    "text-field": ["get", "point_count_abbreviated"],
    "text-font": ["Noto Sans Regular"],
    "text-size": 12,
    "text-allow-overlap": true,
  },
  paint: {
    "text-color": "#F5F2EA",
  },
};

export const UNCLUSTERED_LAYER: LayerProps = {
  id: "trees-unclustered",
  type: "circle",
  filter: ["!", ["has", "point_count"]],
  paint: {
    "circle-color": ["get", "color"],
    "circle-radius": 7.5,
    "circle-stroke-width": 2,
    "circle-stroke-color": "#F8F5EE",
  },
};

export function createSelectedHaloLayer(selectedId: string): LayerProps {
  return {
    id: "trees-selected-halo",
    type: "circle",
    filter: [
      "all",
      ["!", ["has", "point_count"]],
      ["==", ["get", "id"], selectedId],
    ],
    paint: {
      "circle-radius": 13,
      "circle-color": "rgba(234, 184, 75, 0.22)",
      "circle-stroke-width": 3,
      "circle-stroke-color": "#EAB84B",
    },
  };
}

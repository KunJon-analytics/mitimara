import {
  columnVisibilityFeature,
  createPaginatedRowModel,
  rowPaginationFeature,
  tableFeatures,
} from "@tanstack/react-table";

/**
 * Features for the exchange table: column hiding and client-side pagination.
 * Sorting and filtering are not exposed by the UI, so they are left out to
 * keep the client bundle small.
 */
export const exchangeTableFeatures = tableFeatures({
  columnVisibilityFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
});

import { useNavigate } from "@tanstack/react-router";
import type { ShelfToolOpenedRecord } from "@the-office/contracts";
import { useCallback } from "react";
import { pageOfRecord } from "../../shell/shelf-tools/page-of-record.ts";

/** Opens a record in place of the tool, which Back returns to. */
export function useOpenRecord(): (record: ShelfToolOpenedRecord) => void {
  const navigate = useNavigate();
  return useCallback((record) => void navigate(pageOfRecord(record)), [navigate]);
}

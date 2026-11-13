import { useQuery } from "@tanstack/react-query";
import { queryKeys } from "../lib/api";
import { fetchCompanyReport, fetchFilingReport, fetchReportFeed } from "../lib/reports";

export function useReportFeed() {
  return useQuery({ queryKey: queryKeys.reportFeed, queryFn: () => fetchReportFeed(60) });
}

export function useCompanyReport(companyId: string) {
  return useQuery({ queryKey: queryKeys.companyReport(companyId), queryFn: () => fetchCompanyReport(companyId) });
}

export function useFilingReport(reportId: string, enabled = true) {
  return useQuery({ queryKey: queryKeys.filingReport(reportId), queryFn: () => fetchFilingReport(reportId), enabled });
}

import { suiteListSchema, suiteReportSchema, suiteSetupSchema } from "../../domain/suite";
import { request } from "./comparison-api";

export const suiteApi = {
  plan: (signal?: AbortSignal) => request("suite-plan", suiteSetupSchema, undefined, signal),
  list: (signal?: AbortSignal) => request("suites", suiteListSchema, undefined, signal),
  get: (id: string, signal?: AbortSignal) => request(`suites/${id}`, suiteReportSchema, undefined, signal),
  launch: (revision: string) => request("suites", suiteReportSchema, { revision }),
  cancel: (id: string) => request(`suites/${id}/cancel`, suiteReportSchema, {}),
};

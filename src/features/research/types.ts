import { z } from 'zod';

export const CompanyResearchResultSchema = z.object({
  summary: z.string(),
  sources: z.array(z.string()).default([]),
  usage: z.object({ inputTokens: z.number().int().min(0), outputTokens: z.number().int().min(0), estimatedCostUsd: z.number().min(0) }),
});
export type CompanyResearchResult = z.infer<typeof CompanyResearchResultSchema>;

import { z } from 'zod'

export const dependencyInputSchema = z.object({
  name: z.string().trim().min(1),
  version: z.string().trim().min(1),
  skipVersion: z.boolean().optional().default(false),
})

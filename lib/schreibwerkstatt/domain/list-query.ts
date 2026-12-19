import { z } from "zod";
export const listQuerySchema = z.object({
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(100),
  q: z.string().trim().max(200).default(""),
}).strict();
export type ListQuery = z.infer<typeof listQuerySchema>;
export const escapedSearch = (value: string) => Array.from(value, character => ".*+?^${}()|[]\\".includes(character) ? `\\${character}` : character).join("");

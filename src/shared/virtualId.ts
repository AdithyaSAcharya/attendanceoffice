import { z } from "zod";

export const bloodGroups = [
  "",
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
] as const;
export const virtualIdFieldsSchema = z.object({
  designation: z.string().trim().max(80),
  bloodGroup: z.enum(bloodGroups),
});
export const virtualIdStoredSchema = virtualIdFieldsSchema.extend({
  photo: z
    .string()
    .max(600_000)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/)
    .optional(),
});
export type VirtualIdFields = z.infer<typeof virtualIdFieldsSchema>;
export type VirtualIdStored = z.infer<typeof virtualIdStoredSchema>;
export type VirtualId = VirtualIdStored & {
  id: string;
  name: string;
  department: string;
  shift: string;
  joined: string;
  active: number;
  phone: string;
};

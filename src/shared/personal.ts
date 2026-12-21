import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional();
const optionalCode = (pattern: RegExp) =>
  z.union([z.literal(""), z.string().regex(pattern)]).optional();

export const personalPatchSchema = z.object({
  aadhaar: optionalCode(/^(\d{4}|\d{12})$/),
  pan: optionalCode(/^[A-Z]{5}\d{4}[A-Z]$/),
  bankAccount: optionalCode(/^\d{5,34}$/),
  ifsc: optionalCode(/^[A-Z]{4}0[A-Z0-9]{6}$/),
  bankName: optionalText(100),
  branch: optionalText(100),
  aadhaarPurpose: optionalText(160),
  aadhaarConsent: z.boolean().optional(),
});
export type PersonalPatch = z.infer<typeof personalPatchSchema>;
export type PersonalField = Exclude<
  keyof PersonalPatch,
  "aadhaarConsent" | "aadhaarPurpose"
>;
export const personalFields: Record<PersonalField, string> = {
  aadhaar: "Aadhaar number or last four digits",
  pan: "PAN number",
  bankAccount: "Bank account number",
  ifsc: "IFSC code",
  bankName: "Bank name",
  branch: "Bank branch name",
};
export type PersonalSummary = Partial<Record<PersonalField, string>>;

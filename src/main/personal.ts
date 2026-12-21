import {
  personalFields,
  type PersonalField,
  type PersonalPatch,
  type PersonalSummary,
} from "../shared/personal";

export function maskPersonal(details: PersonalPatch): PersonalSummary {
  const result: PersonalSummary = {};
  for (const field of Object.keys(personalFields) as PersonalField[]) {
    const value = details[field];
    if (!value) continue;
    result[field] =
      field === "aadhaar" || field === "pan" || field === "bankAccount"
        ? "•••• " + value.slice(-4)
        : value;
  }
  return result;
}

export function mergePersonal(
  previous: PersonalPatch,
  patch: PersonalPatch,
): PersonalPatch {
  const next = { ...previous };
  for (const field of Object.keys(personalFields) as PersonalField[]) {
    if (patch[field] === undefined) continue;
    if (patch[field]) next[field] = patch[field];
    else delete next[field];
  }
  if (patch.aadhaar !== undefined) {
    delete next.aadhaarPurpose;
    delete next.aadhaarConsent;
    if (patch.aadhaar.length === 12) {
      if (!patch.aadhaarConsent || !patch.aadhaarPurpose)
        throw Error(
          "Confirm consent and enter the lawful purpose for storing a full Aadhaar number.",
        );
      next.aadhaarPurpose = patch.aadhaarPurpose;
      next.aadhaarConsent = true;
    }
  }
  return next;
}

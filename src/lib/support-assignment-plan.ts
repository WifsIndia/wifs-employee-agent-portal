import type { AppRole } from "@/lib/auth";

export const SUPPORT_SUBJECT_ROLES = ["ado", "agent", "company_manager"] as const satisfies readonly AppRole[];
export const SUPPORT_HELPER_ROLES = ["employee", "manager", "company_manager"] as const satisfies readonly AppRole[];

export function isSupportSubjectRole(role: AppRole): boolean {
  return SUPPORT_SUBJECT_ROLES.includes(role as (typeof SUPPORT_SUBJECT_ROLES)[number]);
}

export function isSupportHelperRole(role: AppRole): boolean {
  return SUPPORT_HELPER_ROLES.includes(role as (typeof SUPPORT_HELPER_ROLES)[number]);
}

export function canEditSupportAssignments(isAdmin: boolean, subjectRole: AppRole, formRole: AppRole): boolean {
  return isAdmin && isSupportSubjectRole(subjectRole) && isSupportSubjectRole(formRole);
}

export type ActiveSupportAssignment = { helper_id: string; is_primary: boolean };

export type SupportAssignmentOperation =
  | { type: "add"; helper_id: string; is_primary: boolean }
  | { type: "remove"; helper_id: string }
  | { type: "transfer"; old_helper: string; new_helper: string }
  | { type: "change-primary"; helper_id: string }
  | { type: "clear-primary"; helper_id: string };

export function planSupportAssignmentChanges(
  activeAssignments: ActiveSupportAssignment[],
  selectedHelperIds: string[],
  selectedPrimaryHelperId: string,
): SupportAssignmentOperation[] {
  const activeIds = new Set(activeAssignments.map((assignment) => assignment.helper_id));
  const selectedIds = new Set(selectedHelperIds);
  const desiredPrimary = selectedPrimaryHelperId || "";
  if (desiredPrimary && !selectedIds.has(desiredPrimary)) {
    throw new Error("The primary helper must also be selected.");
  }

  const currentPrimary = activeAssignments.find((assignment) => assignment.is_primary)?.helper_id ?? "";
  let primaryAfterChanges = currentPrimary;
  const removed = [...activeIds].filter((helperId) => !selectedIds.has(helperId));
  const added = [...selectedIds].filter((helperId) => !activeIds.has(helperId));
  const operations: SupportAssignmentOperation[] = [];

  const canTransfer = removed.length === 1 && added.length === 1 && (
    (currentPrimary === removed[0] && desiredPrimary === added[0]) ||
    (currentPrimary !== removed[0] && desiredPrimary === currentPrimary)
  );

  if (canTransfer) {
    const oldHelper = removed[0];
    const newHelper = added[0];
    if (oldHelper && newHelper) {
      operations.push({ type: "transfer", old_helper: oldHelper, new_helper: newHelper });
      removed.length = 0;
      added.length = 0;
      if (primaryAfterChanges === oldHelper) primaryAfterChanges = newHelper;
    }
  }

  for (const helperId of removed) {
    operations.push({ type: "remove", helper_id: helperId });
    if (primaryAfterChanges === helperId) primaryAfterChanges = "";
  }

  for (const helperId of added.filter((id) => id !== desiredPrimary)) {
    operations.push({ type: "add", helper_id: helperId, is_primary: false });
  }
  if (desiredPrimary && added.includes(desiredPrimary)) {
    operations.push({ type: "add", helper_id: desiredPrimary, is_primary: true });
    primaryAfterChanges = desiredPrimary;
  }

  if (desiredPrimary && desiredPrimary !== primaryAfterChanges) {
    operations.push({ type: "change-primary", helper_id: desiredPrimary });
  } else if (!desiredPrimary && primaryAfterChanges && selectedIds.has(primaryAfterChanges)) {
    operations.push({ type: "clear-primary", helper_id: primaryAfterChanges });
  }

  return operations;
}
export const ROLE_NAMES = ["ADMIN","OPERATOR","AUDITOR","VALIDATOR"] as const;
export type RoleName = typeof ROLE_NAMES[number];

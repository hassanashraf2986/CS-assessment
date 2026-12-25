import { SetMetadata } from '@nestjs/common';
import type { Role } from '@lrp/shared';

/** Who may use a route. */
export type AccessRule =
  | { kind: 'PUBLIC' }
  /** Signed in with a password, but the one-time code may still be missing. */
  | { kind: 'BEFORE_CODE' }
  | { kind: 'ROLES'; roles: readonly Role[] };

/** Metadata key under which the rule is stored. */
export const ACCESS_RULE = 'accessRule';

/** Allows anyone, signed in or not. Use only where no patient data can be reached. */
export const Public = () => SetMetadata<string, AccessRule>(ACCESS_RULE, { kind: 'PUBLIC' });

/** Allows a user who has given a correct password but not yet a one-time code. */
export const BeforeCode = () =>
  SetMetadata<string, AccessRule>(ACCESS_RULE, { kind: 'BEFORE_CODE' });

/** Allows only fully signed-in users with one of these roles. */
export const AllowRoles = (...roles: Role[]) =>
  SetMetadata<string, AccessRule>(ACCESS_RULE, { kind: 'ROLES', roles });

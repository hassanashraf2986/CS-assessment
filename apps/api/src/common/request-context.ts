import type { Role } from '@lrp/shared';

/** The signed-in user, as far as the rest of the API needs to know. */
export interface SignedInUser {
  id: string;
  displayName: string;
  role: Role;
}

/** Who is making a request, passed to every service so that actions can be recorded. */
export interface RequestContext {
  requestId: string;
  ipAddress: string | null;
  user: SignedInUser | null;
}

/** A request context that is certain to have a user. */
export type UserContext = RequestContext & { user: SignedInUser };

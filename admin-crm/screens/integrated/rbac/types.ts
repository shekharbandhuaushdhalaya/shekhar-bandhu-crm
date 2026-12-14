import type { AuthUser } from '../../../utils/api/types';

// `GET /auth/users` already returns the staff account shape; the screen's copy
// had drifted (a required `canAccessCash`, two fields the route never sends).
export type UserItem = AuthUser;

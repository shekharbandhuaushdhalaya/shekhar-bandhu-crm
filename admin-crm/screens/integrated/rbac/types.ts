export type UserItem = {
  _id: string;
  name: string;
  email: string;
  role: string;
  canAccessCash: boolean;
  lastActive?: string;
  ipAddress?: string;
  deviceInfo?: string;
};

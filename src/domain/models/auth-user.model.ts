export interface AuthUser {
  id: string; // sub from Google JWT
  email: string;
  name: string;
  picture?: string;
  isAuthorized: boolean;
}

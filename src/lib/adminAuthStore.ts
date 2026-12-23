export interface AdminCredentials {
  email: string;
  name: string;
  updatedAt: string;
}

export function getAdminCredentials(): AdminCredentials {
  return {
    email: (process.env.ADMIN_USERNAME || '').trim().toLowerCase(),
    name: 'Counter365 Super Admin',
    updatedAt: new Date().toISOString(),
  };
}

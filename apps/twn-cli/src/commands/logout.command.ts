import { DeviceAuthService } from '@matheustwn/atlas-auth';

export function handleLogout(): void {
  const auth = new DeviceAuthService();
  const res = auth.logout();

  if (res) {
    console.log('\n[OK] Successfully logged out of Atlas SaaS. Local credentials removed.\n');
  } else {
    console.log('\n[WARN] No active Atlas login session found.\n');
  }
}

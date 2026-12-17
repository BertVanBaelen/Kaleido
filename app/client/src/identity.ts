export function emailInitials(email: string): string {
  return email.split('@', 1)[0]?.slice(0, 2).toUpperCase() ?? '';
}

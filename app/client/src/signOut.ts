export function signOutDisposition(
  response: Response | undefined,
  everywhere: boolean,
): 'success' | 'reauthenticate' | 'error' {
  if (!response) {
    return 'error';
  }
  if (response.ok || (response.status === 401 && !everywhere)) {
    return 'success';
  }
  if (response.status === 401 && everywhere) {
    return 'reauthenticate';
  }
  return 'error';
}

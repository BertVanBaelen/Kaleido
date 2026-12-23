# More than one user: a list of addresses

**Goal:** let the owner give a few other people their own Kaleido on the same add-on, and give passkeys (next) a user to belong to. The owner chose this on 2026-12-23.

**Not included:** sharing or reading each other's journal, registration, invitations, an admin screen, names or pictures.

## Approaches

1. **A list in the add-on options (chosen).** The storage is already per user, so only signing in changes. No new screens.
2. **An admin screen with invitations.** Friendlier, but needs roles, invitation mails and screens for something the owner does once or twice. It can be added later: it would set the same `users.allowed` flag that the options set now.
3. **Open registration.** Rejected: the address is on the public internet.

## Behaviour

- `owner_email` stays: user 1, who keeps the journal when the address changes. `other_emails` is an optional list. Everyone in it signs in with an email code and starts with an empty journal, their own categories, language, time zone and reminders.
- Without `owner_email` nobody can sign in, as before.
- Options apply when the add-on starts. Someone who is no longer listed is signed out everywhere: their devices drop their copy at the next contact, pending codes and reminders stop. The journal stays in the database and returns when the address is listed again.
- `owner_email` cannot become an address that already has a journal of its own; the add-on then refuses to start and says so.
- Whoever manages the Home Assistant can read every journal in the database and its backups. The add-on documentation says so.

## Signing in

- Codes: 3 per 15 minutes **per user**, 5 attempts per code. One person can no longer use up another's codes.
- Requests: 10 codes and 30 attempts per 15 minutes **per visitor**. Behind the tunnel everyone has the tunnel's address, so one stranger could block everybody. The visitor is now taken from Cloudflare's `CF-Connecting-IP`. Someone on the home network can make that header up; the limits per user still hold.
- Someone who knows an address can still use up that person's codes. Passkeys solve that; devices that are signed in are not affected.

## Two people on one device

- A sync round names the user whose changes it sends (`x-kaleido-user`). When the cookie belongs to someone else the server answers 401 `other_user`; the device then stores the new session, which wipes the previous user's copy, and starts over. Without this an unsent day note could end up in another person's journal.
- Storing a session takes the same lock as a sync round, so a round cannot write back what was just wiped.
- Signing in with another address while the previous user still has unsent changes first asks whether they may be deleted.

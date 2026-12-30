// CON-6P — the door (AM-542 B 1; CON-T2 5a). The secret stands in the address
// after "#": 22 characters of base64url (construction/link_service.py:
// SECRET_LENGTH, urlsafe_b64encode). Anything else is no link, and no request
// is made. The page never writes the secret anywhere: it is handed to the
// caller in memory and leaves only in the Authorization header.

const SHAPE = /^#([A-Za-z0-9_-]{22})$/;

export function secretOf(hash: string): string | null {
  const m = SHAPE.exec(hash);
  return m ? m[1] : null;
}

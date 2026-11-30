'use client';

import { useLayoutEffect, useState } from 'react';
import Link from 'next/link';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/hooks/useAuth';
import { authService } from '@/services/auth';

// The one-click link in a form's confirmation email. Its values sit after "#" (never sent to a server). The person confirms with a button,
// so a mail scanner that opens links cannot use the link up; then the address is proven, the account is made if there is none, and their
// response opens in My Submissions.
interface SignInLink {
  email: string;
  /** Where to go once signed in. */
  destination: string;
  /** What Firebase reads the code from. */
  href: string;
}

function readLink(hash: string, origin: string): SignInLink | null {
  const values = new URLSearchParams(hash.replace(/^#/, ''));
  const email = values.get('email');
  const oobCode = values.get('oobCode');
  const apiKey = values.get('apiKey');
  if (!email || !oobCode || !apiKey) return null;
  const response = values.get('response') ?? '';
  return {
    email,
    destination: /^[a-f0-9]{24}$/i.test(response) ? `/my-submissions/${response}` : '/my-submissions',
    href: `${origin}/view-response?${new URLSearchParams({ mode: 'signIn', oobCode, apiKey })}`,
  };
}

export default function ViewResponsePage() {
  const { login } = useAuth();
  // undefined until the address has been read in the browser
  const [link, setLink] = useState<SignInLink | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useLayoutEffect(() => {
    const found = readLink(window.location.hash, window.location.origin);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the part after "#" exists only in the browser
    setLink((current) => found ?? current ?? null);
    // The code leaves the address bar (and the history) at once.
    if (found) window.history.replaceState(null, '', '/view-response');
  }, []);

  const open = async () => {
    if (!link) return;
    setBusy(true);
    setFailed(false);
    try {
      await authService.signInWithLink(link.email, link.href);
      await login(link.destination);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  const signInInstead = `/login?next=${encodeURIComponent(link?.destination ?? '/my-submissions')}`;

  return (
    <main className="flex min-h-screen items-center justify-center bg-(--bg-page) p-4">
      <Card padded={false} className="w-full max-w-110 gap-4 p-6">
        <h1 className="bg-h3 text-(--text-primary)">Your response</h1>
        {link === undefined ? null : link === null ? (
          <p className="bg-body text-(--text-secondary)">This page opens from the button in your confirmation email.</p>
        ) : failed ? (
          <Alert variant="warning" title="This link has expired or was already used.">
            Sign in with {link.email} to see your response.
          </Alert>
        ) : (
          <p className="bg-body text-(--text-secondary) wrap-anywhere">
            Continue as <strong className="text-(--text-primary)">{link.email}</strong> to see and change what you sent.
          </p>
        )}
        {link && !failed && (
          <Button onClick={() => void open()} isLoading={busy}>
            View my response
          </Button>
        )}
        {(link === null || failed) && (
          <Link href={signInInstead} className="bg-body font-semibold text-(--text-link) hover:underline">
            Sign in
          </Link>
        )}
      </Card>
    </main>
  );
}

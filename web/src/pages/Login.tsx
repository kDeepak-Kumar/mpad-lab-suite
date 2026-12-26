import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Anchor, Button, Checkbox, Group, Loader, PasswordInput, PinInput, Progress, Stack, Text, TextInput } from '@mantine/core';
import { isLight } from '../brand';
import type { LoginScene } from '../login/scene';
import { IconCircleCheck, IconMailCheck, IconShieldLock } from '@tabler/icons-react';
import { api } from '../api';

interface Branding {
  name?: string; tagline?: string; logo?: string | null; accreditation?: { body: string; certNo: string } | null; accreditationLogo?: string | null;
  website?: string; phone?: string; email?: string; address?: string; highlights?: string[] | null; accent?: string | null;
}

/** What the picture behind the form is doing: waiting, checking the sign-in, or signed in. */
type Mood = 'idle' | 'press' | 'done';

/** Branded sign-in: the rising building with the company name, and the sign-in form (with two-step code when turned on). */
export function Login({ onLogin }: { onLogin: () => Promise<unknown> }) {
  const { b, accent, ready } = useBranding();
  const [mood, setMood] = useState<Mood>('idle');
  const [sp] = useSearchParams();
  const [email, setEmail] = useState(sp.get('email') ?? '');
  const [sent, setSent] = useState('');
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<'password' | 'code' | 'forgot'>('password');
  const [code, setCode] = useState('');
  const [useBackup, setUseBackup] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const nav = useNavigate();
  useEffect(() => { document.title = b.name ? `Sign in · ${b.name}` : 'Sign in'; }, [b.name]);

  const forgot = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const r = await api<any>('/public/forgot', { body: { email }, quiet: true }); setSent(r.message); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  const submit = async (e?: React.FormEvent, codeArg?: string) => {
    e?.preventDefault(); setBusy(true); setError(''); setMood('press');
    try {
      const r = await api<any>('/auth/login', { body: { email, password, ...(step === 'code' ? { code: codeArg ?? code, remember } : {}) }, quiet: true });
      if (r.twoFactor) { setMood('idle'); setStep('code'); setCode(''); return; }
      setMood('done');
      await onLogin(); nav('/');
    } catch (err) { setMood('idle'); setError((err as Error).message); if (step === 'code') setCode(''); } finally { setBusy(false); }
  };

  return (
    <LoginShell b={b} accent={accent} ready={ready} mood={mood}>
        <form className="login-form" onSubmit={step === 'forgot' ? forgot : submit}>
          {step === 'forgot' ? (
            <Stack gap="md">
              <div>
                <Text className="login-title">Forgot password?</Text>
                <Text size="sm" c="dimmed">Enter your sign-in email. We'll send a link to choose a new password.</Text>
              </div>
              {error && <Alert data-tone="bad" color="red" variant="light">{error}</Alert>}
              {sent ? <Alert data-tone="good" color="teal" variant="light" icon={<IconMailCheck size={18} />}>{sent}</Alert> : <>
                <TextInput label="Email" size="md" type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} autoComplete="username" required autoFocus />
                <Button type="submit" size="md" loading={busy} fullWidth>Send reset link</Button>
              </>}
              <Text size="xs" c="dimmed">No email? Your administrator can send you a reset link from Settings → Users.</Text>
              <Anchor size="sm" component="button" type="button" onClick={() => { setStep('password'); setSent(''); setError(''); }}>← Back to sign in</Anchor>
            </Stack>
          ) : step === 'password' ? (
            <Stack gap="md">
              <div>
                <Text className="login-title">Welcome back</Text>
                <Text size="sm" c="dimmed">Sign in to {splitName(b.name).main || 'your workspace'}</Text>
              </div>
              {!error && sp.get('reason') === 'idle' && <Alert color="blue" variant="light">You were signed out after a period of inactivity. Sign in again to continue.</Alert>}
              {!error && sp.get('reason') === 'expired' && <Alert color="blue" variant="light">Your session ended. Sign in again to continue.</Alert>}
              {error && <Alert data-tone="bad" color="red" variant="light">{error}</Alert>}
              <TextInput label="Email" size="md" type="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} autoComplete="username" required autoFocus />
              <div>
                <PasswordInput label="Password" size="md" value={password} onChange={(e) => setPassword(e.currentTarget.value)} autoComplete="current-password" required />
                <Group justify="flex-end" mt={6}><Anchor size="sm" component="button" type="button" onClick={() => { setStep('forgot'); setError(''); }}>Forgot password?</Anchor></Group>
              </div>
              <Button type="submit" size="md" loading={busy} fullWidth>Sign in</Button>
            </Stack>
          ) : (
            <Stack gap="md">
              <div style={{ textAlign: 'center' }}>
                <IconShieldLock size={40} />
                <Text className="login-title">Two-step verification</Text>
                <Text size="sm" c="dimmed">{useBackup ? 'Enter one of your backup codes.' : 'Enter the 6-digit code from your authenticator app.'}</Text>
              </div>
              {error && <Alert data-tone="bad" color="red" variant="light">{error}</Alert>}
              {useBackup
                ? <TextInput label="Backup code" placeholder="xxxxx-xxxxx" value={code} onChange={(e) => setCode(e.currentTarget.value)} autoFocus />
                : <div style={{ display: 'flex', justifyContent: 'center' }}><PinInput length={6} type="number" oneTimeCode autoFocus size="lg" value={code} onChange={setCode} onComplete={(v) => submit(undefined, v)} /></div>}
              <Checkbox label="Trust this device for 30 days" checked={remember} onChange={(e) => setRemember(e.currentTarget.checked)} />
              <Button type="submit" size="md" loading={busy} fullWidth disabled={useBackup ? code.length < 9 : code.length !== 6}>Verify</Button>
              <Stack gap={4} align="center">
                <Anchor size="sm" component="button" type="button" onClick={() => { setUseBackup(!useBackup); setCode(''); setError(''); }}>{useBackup ? 'Use the authenticator app instead' : 'Lost your phone? Use a backup code'}</Anchor>
                <Anchor size="sm" c="dimmed" component="button" type="button" onClick={() => { setStep('password'); setError(''); }}>Back</Anchor>
              </Stack>
            </Stack>
          )}
        </form>
    </LoginShell>
  );
}

/** "MPAD QC LAB PRIVATE LIMITED" → "MPAD QC LAB" and "Private Limited", so the name itself stands out. */
export function splitName(full?: string) {
  const m = /^(.+?)[\s,]+((?:private|pvt\.?|\(p\))\s*(?:limited|ltd\.?)|limited|ltd\.?|llp|l\.l\.c\.?|llc)$/i.exec((full ?? '').trim());
  if (!m) return { main: (full ?? '').trim(), suffix: '' };
  const suffix = m[2].length > 4 ? m[2].toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : m[2];
  return { main: m[1], suffix };
}

/** Cuts the empty margin off a picture, so a seal in a wide strip still shows at a readable size. */
function useTrimmed(src?: string | null) {
  const [out, setOut] = useState<string>();
  useEffect(() => {
    if (!src) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      let url = src;
      try {
        const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
          const i = (y * c.width + x) * 4;
          if (d[i + 3] < 40 || Math.min(d[i], d[i + 1], d[i + 2]) > 240) continue;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
        if (x1 > x0 && y1 > y0) {
          const t = document.createElement('canvas'); t.width = x1 - x0 + 1; t.height = y1 - y0 + 1;
          t.getContext('2d')!.drawImage(c, -x0, -y0); url = t.toDataURL();
        }
      } catch { /* keep the picture as it is */ }
      if (live) setOut(url);
    };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  return out;
}

/** The headline: letters rise one after another. Screen readers get the plain sentence. */
function Headline({ text }: { text: string }) {
  let n = 0;
  return (
    <h1 aria-label={text}>
      {text.split(/\s+/).map((w, i) => <span key={i} aria-hidden="true">{[...w].map((c) => <i key={n} style={{ animationDelay: `${1.2 + n++ * 0.026}s` }}>{c}</i>)}</span>)}
    </h1>
  );
}

/** Branded frame shared by sign-in, forgot password and set-password screens: the rising building and a dark form card. */
export function LoginShell({ b, accent, ready, mood = 'idle', children }: { b: Branding; accent: string; ready: boolean; mood?: Mood; children: React.ReactNode }) {
  const highlights = (b.highlights ?? []).filter(Boolean);
  const { main, suffix } = splitName(b.name);
  const title = main || 'Laboratory Suite';
  const tagline = (b.tagline ?? '').replace(/^[\s*]+|[\s*]+$/g, '');
  const seal = useTrimmed(b.accreditationLogo);
  const sky = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null);
  const scene = useRef<LoginScene | null>(null);
  const now = useRef({ title: '', mood }); now.current = { title: ready ? title : '', mood };
  // the form paints first; the picture loads after it and is never needed to sign in
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => {
      import('../login/scene').then(({ startScene }) => {
        if (!live || !sky.current || !stage.current || !tags.current) return;
        scene.current = startScene(sky.current, stage.current, [...tags.current.children] as HTMLElement[]);
        scene.current?.setName(now.current.title); scene.current?.[now.current.mood]();
        if (!scene.current) sky.current.classList.add('plain');
      }).catch(() => sky.current?.classList.add('plain'));
    }, 60);
    return () => { live = false; clearTimeout(id); scene.current?.destroy(); scene.current = null; };
  }, []);
  useEffect(() => { if (ready) scene.current?.setName(title); }, [ready, title]);
  useEffect(() => { scene.current?.[mood](); }, [mood]);
  // the page sits on dark ground, also where a phone lets it be pulled past its edge
  useLayoutEffect(() => { const s = document.body.style, was = s.background; s.background = '#0b2a2e'; return () => { s.background = was; }; }, []);
  return (
    <div className="login-wrap" style={{ ['--login-acc' as string]: accent, ['--login-acc-on' as string]: isLight(accent) || accent === LOGIN_ACCENT ? '#2a0f02' : '#fff' }}>
      <div className="login-sky" ref={sky} aria-hidden="true">
        <div className="login-tags" ref={tags}><span>Steel bars</span><span>Concrete</span><span>Soil</span></div>
      </div>
      <aside className="login-story">
        {ready ? (
          <div className="login-name">
            {b.logo ? <img src={b.logo} alt="" /> : <span className="login-initial">{title.slice(0, 1)}</span>}
            <div>{title}{suffix && <small>{suffix}</small>}</div>
          </div>
        ) : <div className="login-name" />}
        <div className="login-stage" ref={stage} />
        <div className="login-words">
          {ready && tagline && <Headline text={tagline} />}
          {highlights.length > 0 && <ul>{highlights.slice(0, 4).map((p, i) => <li key={i}>{p}</li>)}</ul>}
        </div>
      </aside>
      <main className="login-main">
        <div className="login-card">
          {children}
          {b.accreditation && (
            <div className="login-acc">
              {seal && <img src={seal} alt="" />}
              <div>{b.accreditation.body} accredited<small>Certificate {b.accreditation.certNo}</small></div>
            </div>
          )}
          <Text className="login-foot">Secured sign-in with new-device alerts{b.name ? `. © ${new Date().getFullYear()} ${b.name}` : ''}</Text>
        </div>
      </main>
    </div>
  );
}

const LOGIN_ACCENT = '#ff8a45';
export function useBranding() {
  const [b, setB] = useState<Branding>({});
  const [ready, setReady] = useState(false);
  useEffect(() => { api<Branding>('/public/branding', { quiet: true }).then(setB).catch(() => undefined).finally(() => setReady(true)); }, []);
  const accent = b.accent && /^#[0-9a-f]{6}$/i.test(b.accent) ? b.accent : LOGIN_ACCENT;
  return { b, accent, ready };
}

/** Password strength hint shown while choosing a password. */
export function strength(p: string) {
  let n = 0;
  if (p.length >= 8) n++; if (p.length >= 12) n++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++; if (/\d/.test(p)) n++; if (/[^A-Za-z0-9]/.test(p)) n++;
  return { score: n, label: ['Too short', 'Weak', 'Fair', 'Good', 'Strong', 'Very strong'][n], color: ['red', 'red', 'orange', 'yellow', 'teal', 'green'][n] };
}
export const passwordOk = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

/** /welcome/:token (new user invitation) and /reset/:token (forgot password). */
export function SetPasswordPage() {
  const { token } = useParams();
  const { b, accent, ready } = useBranding();
  const [info, setInfo] = useState<any>(undefined);
  const [err, setErr] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<null | { signedIn: boolean; email: string }>(null);
  useEffect(() => { api<any>(`/public/token/${encodeURIComponent(token ?? '')}`, { quiet: true }).then(setInfo).catch((e) => { setErr(e.message); setInfo(null); }); }, [token]);
  const invite = info?.purpose === 'invite';
  useEffect(() => { document.title = invite ? 'Set up your account' : 'Choose a new password'; }, [invite]);
  const st = strength(pw);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api<any>(`/public/token/${encodeURIComponent(token ?? '')}`, { body: { password: pw }, quiet: true }); setDone(r); if (r.signedIn) setTimeout(() => { window.location.href = '/'; }, 1400); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <LoginShell b={b} accent={accent} ready={ready}>
      <form className="login-form" onSubmit={submit}>
        {info === undefined ? <Stack align="center"><Loader /></Stack> : info === null ? (
          <Stack gap="md">
            <Text className="login-title">Link not valid</Text>
            <Alert data-tone="bad" color="orange" variant="light">{err}</Alert>
            <Button component="a" href="/login" variant="light">Go to sign in</Button>
          </Stack>
        ) : done ? (
          <Stack gap="md" align="center" ta="center">
            <IconCircleCheck size={48} color="#12b76a" />
            <Text className="login-title">{invite ? 'Your account is ready' : 'Password changed'}</Text>
            <Text size="sm" c="dimmed">{done.signedIn ? 'Signing you in…' : 'Sign in with your new password and your authenticator code.'}</Text>
            {!done.signedIn && <Button component="a" href={`/login?email=${encodeURIComponent(done.email)}`}>Sign in</Button>}
          </Stack>
        ) : (
          <Stack gap="md">
            <div>
              <Text className="login-title">{invite ? `Welcome, ${info.name.split(' ')[0]}` : 'Choose a new password'}</Text>
              <Text size="sm" c="dimmed">{invite ? `Your email is confirmed. Set a password to start using ${info.company}.` : `For ${info.email}`}</Text>
            </div>
            {invite && <TextInput label="Sign-in email" value={info.email} readOnly rightSection={<IconCircleCheck size={18} color="#12b76a" />} />}
            {err && <Alert data-tone="bad" color="red" variant="light">{err}</Alert>}
            <div>
              <PasswordInput label="New password" size="md" value={pw} onChange={(e) => setPw(e.currentTarget.value)} autoComplete="new-password" autoFocus required />
              {pw && <><Progress mt={6} size="sm" value={(st.score / 5) * 100} color={st.color} /><Text size="xs" c="dimmed" mt={2}>{st.label} · at least 8 characters with letters and a number</Text></>}
            </div>
            <PasswordInput label="Confirm password" size="md" value={pw2} onChange={(e) => setPw2(e.currentTarget.value)} autoComplete="new-password" required
              error={pw2 && pw2 !== pw ? 'Passwords do not match' : undefined} />
            <Button type="submit" size="md" loading={busy} fullWidth disabled={!passwordOk(pw) || pw !== pw2}>{invite ? 'Set password and continue' : 'Save new password'}</Button>
          </Stack>
        )}
      </form>
    </LoginShell>
  );
}

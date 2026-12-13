import React, { useState } from 'react';
import { ShieldCheck, KeyRound, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError } from '../lib/api';
import { BrandLogo } from '../components/ui/BrandLogo';
import { Button, Card, Input } from '../components/ui/primitives';

export const LoginPage: React.FC = () => {
  const { needsBootstrap, refreshSession } = useAuth();
  const { pushToast } = useToast();

  const [mode, setMode] = useState<'login' | 'invite'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Login fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Bootstrap fields
  const [adminName, setAdminName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('IronFrame Studio');
  const [brandName, setBrandName] = useState('IronFrame Media');

  // Invite fields
  const [inviteCode, setInviteCode] = useState('');
  const [inviteName, setInviteName] = useState('');

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await apiFetch('/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          name: adminName,
          email,
          password,
          workspaceName,
          brandName,
        }),
      });
      pushToast('success', 'Studio initialized', 'Administrator account and workspace created.');
      await refreshSession();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Failed to initialize studio');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      await refreshSession();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Sign in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await apiFetch('/auth/accept-invite', {
        method: 'POST',
        body: JSON.stringify({ inviteCode, name: inviteName, password }),
      });
      pushToast('success', 'Welcome to IRONFRAME AI', 'Your team membership is active.');
      await refreshSession();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not accept invitation');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090909] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center gap-3">
          <BrandLogo variant="red-white" size="lg" />
          <p className="text-xs text-[#A1A1AA]">
            Private AI-assisted short-form video production studio
          </p>
        </div>

        <Card padding="lg">
          {needsBootstrap ? (
            <form onSubmit={handleBootstrap} className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
                <ShieldCheck className="w-4 h-4 text-[#E03131]" />
                Initial Studio Setup
              </div>
              <p className="text-xs text-[#A1A1AA]">
                No users exist yet. Create the primary Administrator account, initial workspace, and
                first content brand.
              </p>

              <Input
                label="Administrator Name"
                value={adminName}
                onChange={(e) => setAdminName(e.target.value)}
                placeholder="e.g. Anshumann"
                required
              />
              <Input
                label="Email Address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@studio.local"
                required
              />
              <Input
                label="Password (min 8 chars)"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
              />
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label="Workspace Name"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  required
                />
                <Input
                  label="Initial Brand"
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  required
                />
              </div>

              {errorMsg && (
                <div className="text-xs text-[#D64545] bg-[#D64545]/10 border border-[#D64545]/30 rounded-lg p-2.5">
                  {errorMsg}
                </div>
              )}

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                Initialize IRONFRAME AI
              </Button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
                  <KeyRound className="w-4 h-4 text-[#E03131]" />
                  Team Sign In
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setMode('invite');
                  }}
                  className="text-xs text-[#A1A1AA] hover:text-[#F5F5F5] cursor-pointer"
                >
                  Have an invite code?
                </button>
              </div>

              <Input
                label="Email Address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.local"
                required
              />
              <Input
                label="Password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              {errorMsg && (
                <div className="text-xs text-[#D64545] bg-[#D64545]/10 border border-[#D64545]/30 rounded-lg p-2.5">
                  {errorMsg}
                </div>
              )}

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                Sign In to Workspace
              </Button>
            </form>
          ) : (
            <form onSubmit={handleAcceptInvite} className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F5F5]">
                  <UserPlus className="w-4 h-4 text-[#E03131]" />
                  Join via Team Invite
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg('');
                    setMode('login');
                  }}
                  className="text-xs text-[#A1A1AA] hover:text-[#F5F5F5] cursor-pointer"
                >
                  Back to sign in
                </button>
              </div>

              <Input
                label="Invitation Code"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="12-character code"
                required
              />
              <Input
                label="Your Name"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                required
              />
              <Input
                label="Choose Password (min 8 chars)"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />

              {errorMsg && (
                <div className="text-xs text-[#D64545] bg-[#D64545]/10 border border-[#D64545]/30 rounded-lg p-2.5">
                  {errorMsg}
                </div>
              )}

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                Activate Account
              </Button>
            </form>
          )}
        </Card>

        <p className="text-center text-[11px] text-[#71717A]">
          Private internal workspace · Role-based access enforced server-side
        </p>
      </div>
    </div>
  );
};

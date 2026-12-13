import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UserPlus, Plus, Trash2, Building2, Layers } from 'lucide-react';
import {
  ASPECT_RATIOS,
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  LANGUAGES,
  LANGUAGE_LABELS,
  ROLES,
  ROLE_LABELS,
  type AspectRatio,
  type ContentCategory,
  type ContentLanguage,
  type Role,
} from '@ironframe/shared';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiFetch, ApiError, formatDateShort } from '../lib/api';
import {
  Badge,
  Button,
  Card,
  Dialog,
  IconButton,
  Input,
  LoadingState,
  Select,
  Textarea,
} from '../components/ui/primitives';

export const TeamWorkspacePage: React.FC = () => {
  const { activeWorkspace, brands, refreshBrands, refreshSession, user } = useAuth();
  const { pushToast } = useToast();
  const qc = useQueryClient();

  const isAdmin = activeWorkspace?.role === 'ADMIN';

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteMode, setInviteMode] = useState<'direct' | 'code'>('direct');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('EDITOR');
  const [directName, setDirectName] = useState('');
  const [directPass, setDirectPass] = useState('');
  const [submittingInvite, setSubmittingInvite] = useState(false);

  const [brandOpen, setBrandOpen] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandNiche, setBrandNiche] = useState<ContentCategory>('BOXING_COMBAT');
  const [brandLang, setBrandLang] = useState<ContentLanguage>('ENGLISH');
  const [brandAspect, setBrandAspect] = useState<AspectRatio>('9:16');
  const [brandWatermark, setBrandWatermark] = useState('IRONFRAME AI');
  const [brandDesc, setBrandDesc] = useState('');
  const [savingBrand, setSavingBrand] = useState(false);

  const [wsOpen, setWsOpen] = useState(false);
  const [wsName, setWsName] = useState('');
  const [wsBrand, setWsBrand] = useState('');

  const { data: teamData, isLoading } = useQuery({
    queryKey: ['team-members', activeWorkspace?.id],
    queryFn: () =>
      apiFetch<{
        members: Array<{
          id: string;
          user_id: string;
          role: Role;
          name: string;
          email: string;
          created_at: string;
        }>;
        invitations: Array<{
          id: string;
          email: string;
          role: Role;
          invite_code: string;
          expires_at: string;
        }>;
      }>('/team/members'),
    enabled: Boolean(activeWorkspace),
  });

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingInvite(true);
    try {
      const payload =
        inviteMode === 'direct'
          ? {
              email: inviteEmail,
              role: inviteRole,
              directCreateName: directName,
              directCreatePassword: directPass,
            }
          : { email: inviteEmail, role: inviteRole };

      const res = await apiFetch<{
        mode: string;
        invitation?: { invite_code: string };
      }>('/team/invite', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setInviteOpen(false);
      setInviteEmail('');
      setDirectName('');
      setDirectPass('');
      qc.invalidateQueries({ queryKey: ['team-members'] });
      if (res.invitation) {
        pushToast('success', 'Invite code generated', `Code: ${res.invitation.invite_code}`);
      } else {
        pushToast('success', 'Team member created');
      }
    } catch (err) {
      pushToast('error', 'Invite failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSubmittingInvite(false);
    }
  };

  const handleRoleChange = async (memberId: string, role: Role) => {
    try {
      await apiFetch(`/team/members/${memberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      qc.invalidateQueries({ queryKey: ['team-members'] });
      pushToast('success', 'Role updated');
    } catch (err) {
      pushToast('error', 'Update failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    try {
      await apiFetch(`/team/members/${memberId}`, { method: 'DELETE' });
      qc.invalidateQueries({ queryKey: ['team-members'] });
      pushToast('info', 'Member removed');
    } catch (err) {
      pushToast('error', 'Remove failed', err instanceof ApiError ? err.message : '');
    }
  };

  const handleCreateBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingBrand(true);
    try {
      await apiFetch('/workspaces/brands', {
        method: 'POST',
        body: JSON.stringify({
          name: brandName,
          description: brandDesc,
          niche: brandNiche,
          primaryLanguage: brandLang,
          defaultAspectRatio: brandAspect,
          watermarkText: brandWatermark,
        }),
      });
      setBrandOpen(false);
      setBrandName('');
      setBrandDesc('');
      await refreshBrands();
      pushToast('success', 'Brand created');
    } catch (err) {
      pushToast('error', 'Brand creation failed', err instanceof ApiError ? err.message : '');
    } finally {
      setSavingBrand(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/workspaces', {
        method: 'POST',
        body: JSON.stringify({
          name: wsName,
          initialBrandName: wsBrand || undefined,
        }),
      });
      setWsOpen(false);
      setWsName('');
      setWsBrand('');
      await refreshSession();
      pushToast('success', 'Workspace created');
    } catch (err) {
      pushToast('error', 'Workspace creation failed', err instanceof ApiError ? err.message : '');
    }
  };

  if (isLoading) return <LoadingState label="Loading team and brands..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
            Team & Brand Workspace
          </h1>
          <p className="text-xs text-[#A1A1AA] mt-0.5">
            Role-based access control, team invitations, and multi-brand isolation
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setWsOpen(true)}>
              <Building2 className="w-4 h-4" /> New Workspace
            </Button>
            <Button variant="secondary" onClick={() => setBrandOpen(true)}>
              <Layers className="w-4 h-4" /> Add Brand
            </Button>
            <Button variant="primary" onClick={() => setInviteOpen(true)}>
              <UserPlus className="w-4 h-4" /> Add Team Member
            </Button>
          </div>
        )}
      </div>

      {/* Team Members */}
      <Card padding="none" className="overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#2B2B2B] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Team Members ({teamData?.members.length || 0})
          </h2>
          <span className="text-[11px] text-[#71717A]">
            Administrator · Editor · Reviewer permissions enforced on backend
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#2B2B2B] bg-[#111111] text-[#A1A1AA]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Name</th>
                <th className="px-4 py-2.5 font-medium">Email</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Joined</th>
                {isAdmin && <th className="px-4 py-2.5 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2B2B2B]">
              {(teamData?.members || []).map((m) => (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-medium text-[#F5F5F5]">
                    {m.name} {m.user_id === user?.id && <span className="text-[#71717A]">(You)</span>}
                  </td>
                  <td className="px-4 py-3 text-[#A1A1AA]">{m.email}</td>
                  <td className="px-4 py-3">
                    {isAdmin && m.user_id !== user?.id ? (
                      <Select
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value as Role)}
                        className="h-7 text-xs w-36"
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Badge tone={m.role === 'ADMIN' ? 'red' : 'neutral'}>
                        {ROLE_LABELS[m.role]}
                      </Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[#71717A]">{formatDateShort(m.created_at)}</td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      {m.user_id !== user?.id && (
                        <IconButton label="Remove member" onClick={() => handleRemoveMember(m.id)}>
                          <Trash2 className="w-3.5 h-3.5 text-[#71717A] hover:text-[#D64545]" />
                        </IconButton>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Pending Invitations */}
      {isAdmin && (teamData?.invitations || []).length > 0 && (
        <Card padding="md" className="space-y-2.5">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">Pending Invitation Codes</h2>
          <div className="space-y-2">
            {teamData?.invitations.map((inv) => (
              <div
                key={inv.id}
                className="p-2.5 rounded-lg bg-[#111111] border border-[#2B2B2B] flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span>
                  <strong className="text-[#F5F5F5]">{inv.email}</strong> ({ROLE_LABELS[inv.role]})
                </span>
                <span className="font-mono text-[#E03131]">Code: {inv.invite_code}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Brands (Multi-Brand Expansion) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F5F5F5]">
            Brands & Content Channels ({brands.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {brands.map((b) => (
            <Card key={b.id} padding="md" className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#F5F5F5]">{b.name}</h3>
                <Badge tone="neutral">{b.default_aspect_ratio}</Badge>
              </div>
              <p className="text-xs text-[#A1A1AA]">{b.description || 'No description.'}</p>
              <div className="text-[11px] text-[#71717A] pt-1 flex flex-wrap gap-2">
                <span>{CATEGORY_LABELS[b.niche as keyof typeof CATEGORY_LABELS] || b.niche}</span>
                <span>·</span>
                <span>
                  {LANGUAGE_LABELS[b.primary_language as keyof typeof LANGUAGE_LABELS] ||
                    b.primary_language}
                </span>
                <span>·</span>
                <span className="tabular-nums">{b.active_project_count ?? 0} projects</span>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Invite / Direct Create Dialog */}
      <Dialog open={inviteOpen} onClose={() => setInviteOpen(false)} title="Add Team Member">
        <form onSubmit={handleInviteSubmit} className="space-y-3.5">
          <div className="flex gap-2">
            <Button
              variant={inviteMode === 'direct' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setInviteMode('direct')}
            >
              Direct Account Setup
            </Button>
            <Button
              variant={inviteMode === 'code' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setInviteMode('code')}
            >
              Generate Invite Code
            </Button>
          </div>
          <Input
            label="Email"
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />
          <Select
            label="Role"
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as Role)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </Select>
          {inviteMode === 'direct' && (
            <>
              <Input
                label="Member Name"
                value={directName}
                onChange={(e) => setDirectName(e.target.value)}
                required
              />
              <Input
                label="Initial Password (min 8 chars)"
                type="password"
                minLength={8}
                value={directPass}
                onChange={(e) => setDirectPass(e.target.value)}
                required
              />
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submittingInvite}>
              {inviteMode === 'direct' ? 'Create Member' : 'Create Invite Code'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Brand Dialog */}
      <Dialog open={brandOpen} onClose={() => setBrandOpen(false)} title="Create Content Brand">
        <form onSubmit={handleCreateBrand} className="space-y-3.5">
          <Input
            label="Brand Name"
            value={brandName}
            onChange={(e) => setBrandName(e.target.value)}
            placeholder="e.g. IronFrame Combat"
            required
          />
          <Textarea
            label="Description"
            value={brandDesc}
            onChange={(e) => setBrandDesc(e.target.value)}
            rows={2}
          />
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Primary Niche"
              value={brandNiche}
              onChange={(e) => setBrandNiche(e.target.value as ContentCategory)}
            >
              {CONTENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
            <Select
              label="Primary Language"
              value={brandLang}
              onChange={(e) => setBrandLang(e.target.value as ContentLanguage)}
            >
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {LANGUAGE_LABELS[l]}
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              label="Default Format"
              value={brandAspect}
              onChange={(e) => setBrandAspect(e.target.value as AspectRatio)}
            >
              {ASPECT_RATIOS.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </Select>
            <Input
              label="Watermark Label"
              value={brandWatermark}
              onChange={(e) => setBrandWatermark(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setBrandOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={savingBrand}>
              <Plus className="w-3.5 h-3.5" /> Create Brand
            </Button>
          </div>
        </form>
      </Dialog>

      {/* New Workspace Dialog */}
      <Dialog open={wsOpen} onClose={() => setWsOpen(false)} title="Create New Workspace">
        <form onSubmit={handleCreateWorkspace} className="space-y-3.5">
          <Input
            label="Workspace Name"
            value={wsName}
            onChange={(e) => setWsName(e.target.value)}
            required
          />
          <Input
            label="Initial Brand Name (Optional)"
            value={wsBrand}
            onChange={(e) => setWsBrand(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setWsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create Workspace
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
};

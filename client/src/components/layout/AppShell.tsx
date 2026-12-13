import React, { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  PlusSquare,
  FileText,
  Scissors,
  Clapperboard,
  TrendingUp,
  FolderOpen,
  Briefcase,
  Calendar,
  BarChart3,
  Users,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Bell,
  Plus,
  LogOut,
  Menu,
  X,
  Activity,
} from 'lucide-react';
import { ROLE_LABELS } from '@ironframe/shared';
import { useAuth } from '../../contexts/AuthContext';
import { apiFetch } from '../../lib/api';
import { BrandLogo } from '../ui/BrandLogo';
import { Button, IconButton } from '../ui/primitives';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/create', label: 'Create Video', icon: PlusSquare },
  { to: '/script-studio', label: 'AI Script Studio', icon: FileText },
  { to: '/clip-studio', label: 'Clip Studio', icon: Scissors },
  { to: '/ai-video-studio', label: 'AI Video Studio', icon: Clapperboard },
  { to: '/trends', label: 'Trend Research', icon: TrendingUp },
  { to: '/media', label: 'Media Library', icon: FolderOpen },
  { to: '/projects', label: 'Projects', icon: Briefcase },
  { to: '/calendar', label: 'Content Calendar', icon: Calendar },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/team', label: 'Team Workspace', icon: Users },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    user,
    workspaces,
    activeWorkspace,
    brands,
    activeBrandId,
    setActiveBrandId,
    selectWorkspace,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const { data: notifData } = useQuery({
    queryKey: ['notifications', activeWorkspace?.id],
    queryFn: () =>
      apiFetch<{
        notifications: Array<{
          id: string;
          title: string;
          message: string;
          link: string | null;
          is_read: boolean;
          created_at: string;
        }>;
      }>('/notifications'),
    enabled: Boolean(activeWorkspace),
    refetchInterval: 15000,
  });

  const { data: jobsData } = useQuery({
    queryKey: ['jobs-header', activeWorkspace?.id],
    queryFn: () => apiFetch<{ jobs: Array<{ id: string; status: string }> }>('/jobs'),
    enabled: Boolean(activeWorkspace),
    refetchInterval: 4000,
  });

  const unreadCount = (notifData?.notifications || []).filter((n) => !n.is_read).length;
  const activeJobsCount = (jobsData?.jobs || []).filter(
    (j) => j.status === 'QUEUED' || j.status === 'RUNNING',
  ).length;

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    navigate(`/projects?search=${encodeURIComponent(globalSearch.trim())}`);
  };

  const markAllRead = async () => {
    await apiFetch('/notifications/read-all', { method: 'POST' });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const SidebarContent = ({ isMobile = false }: { isMobile?: boolean }) => (
    <div className="flex flex-col h-full bg-[#111111] border-r border-[#2B2B2B]">
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#2B2B2B] shrink-0">
        <NavLink to="/" className="flex items-center" onClick={() => isMobile && setMobileOpen(false)}>
          <BrandLogo variant="red-white" symbolOnly={collapsed && !isMobile} size="sm" />
        </NavLink>
        {!isMobile ? (
          <IconButton
            label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </IconButton>
        ) : (
          <IconButton label="Close menu" onClick={() => setMobileOpen(false)}>
            <X className="w-4 h-4" />
          </IconButton>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-0.5" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => isMobile && setMobileOpen(false)}
              title={collapsed && !isMobile ? item.label : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-[#E03131]/12 text-[#F5F5F5] border-l-2 border-[#E03131]'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F5] hover:bg-[#181818] border-l-2 border-transparent'
                } ${collapsed && !isMobile ? 'justify-center px-0' : ''}`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#2B2B2B] shrink-0">
        {(!collapsed || isMobile) && activeWorkspace ? (
          <div className="bg-[#181818] border border-[#2B2B2B] rounded-lg p-2.5">
            <div className="text-[11px] text-[#71717A] uppercase tracking-wider">Active Role</div>
            <div className="text-xs font-medium text-[#F5F5F5] mt-0.5">
              {ROLE_LABELS[activeWorkspace.role]}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#090909] text-[#F5F5F5]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] h-full">
            <SidebarContent isMobile />
          </div>
          <div className="flex-1 bg-black/70" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="h-16 bg-[#111111]/95 backdrop-blur border-b border-[#2B2B2B] px-4 lg:px-7 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <IconButton
              label="Open navigation menu"
              className="lg:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-5 h-5" />
            </IconButton>

            {/* Workspace Selector */}
            <select
              aria-label="Active workspace"
              value={activeWorkspace?.id || ''}
              onChange={(e) => selectWorkspace(e.target.value)}
              className="bg-[#181818] border border-[#2B2B2B] rounded-lg px-2.5 h-8 text-xs font-medium text-[#F5F5F5] focus:outline-none focus:border-[#E03131] max-w-[165px]"
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>

            {/* Brand Filter Selector */}
            {brands.length > 0 && (
              <select
                aria-label="Active brand filter"
                value={activeBrandId}
                onChange={(e) => setActiveBrandId(e.target.value)}
                className="hidden sm:block bg-[#181818] border border-[#2B2B2B] rounded-lg px-2.5 h-8 text-xs text-[#A1A1AA] focus:outline-none focus:border-[#E03131] max-w-[155px]"
              >
                <option value="">All Brands ({brands.length})</option>
                {brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Search */}
          <form onSubmit={handleGlobalSearch} className="hidden md:flex flex-1 max-w-sm">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search projects..."
                className="w-full h-8 pl-8 pr-3 bg-[#181818] border border-[#2B2B2B] rounded-lg text-xs text-[#F5F5F5] placeholder:text-[#71717A] focus:outline-none focus:border-[#E03131]"
              />
            </div>
          </form>

          {/* Right controls */}
          <div className="flex items-center gap-2">
            {activeJobsCount > 0 && (
              <button
                type="button"
                onClick={() => navigate('/clip-studio')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-sky-500/12 border border-sky-500/30 text-sky-400 text-xs font-medium cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5 animate-pulse" />
                <span className="tabular-nums">{activeJobsCount} rendering</span>
              </button>
            )}

            {activeWorkspace?.role !== 'REVIEWER' && (
              <Button variant="primary" size="sm" onClick={() => navigate('/create')}>
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Quick Create</span>
              </Button>
            )}

            {/* Notifications */}
            <div className="relative">
              <IconButton
                label="Notifications"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#E03131]" />
                )}
              </IconButton>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#181818] border border-[#2B2B2B] rounded-xl shadow-2xl z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-[#2B2B2B] flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#F5F5F5]">Notifications</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-[11px] text-[#E03131] hover:underline cursor-pointer"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#2B2B2B]">
                    {(notifData?.notifications || []).length === 0 ? (
                      <div className="p-4 text-xs text-[#71717A] text-center">
                        No notifications yet.
                      </div>
                    ) : (
                      (notifData?.notifications || []).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/notifications/${n.id}/read`, { method: 'POST' });
                            qc.invalidateQueries({ queryKey: ['notifications'] });
                            setNotifOpen(false);
                            if (n.link) navigate(n.link);
                          }}
                          className={`w-full text-left px-3.5 py-2.5 hover:bg-[#222222] transition-colors cursor-pointer ${
                            !n.is_read ? 'bg-[#E03131]/5' : ''
                          }`}
                        >
                          <div className="text-xs font-medium text-[#F5F5F5]">{n.title}</div>
                          <div className="text-[11px] text-[#A1A1AA] mt-0.5">{n.message}</div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* User Pill + Sign Out */}
            <div className="flex items-center gap-2 pl-2 border-l border-[#2B2B2B]">
              <div className="hidden xl:block text-right leading-tight">
                <div className="text-xs font-medium text-[#F5F5F5]">{user?.name}</div>
                <div className="text-[11px] text-[#71717A]">{user?.email}</div>
              </div>
              <IconButton label="Sign out" onClick={logout}>
                <LogOut className="w-4 h-4" />
              </IconButton>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
};

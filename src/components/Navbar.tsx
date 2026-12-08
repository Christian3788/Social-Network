import { useEffect, useRef, useState } from 'react';
import { Bell, Check, LogOut, X } from 'lucide-react';
import { formatRelativeTime } from '../lib/api';
import type { ActiveTab, NotificationItem, User } from '../types';
import { Avatar } from './Avatar';

interface NavbarProps {
  currentUser: User;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenProfile: (userId: string) => void;
  onOpenGroup: (groupId: string) => void;
  notifications: NotificationItem[];
  unreadMessages: number;
  onRespondNotification: (notif: NotificationItem, action: 'accept' | 'decline') => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export function Navbar({
  currentUser,
  activeTab,
  onSelectTab,
  onOpenProfile,
  onOpenGroup,
  notifications,
  unreadMessages,
  onRespondNotification,
  onMarkAllRead,
  onLogout,
}: NavbarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const drawerRef = useRef<HTMLDivElement | null>(null);

  const unreadNotifications = notifications.filter((n) => n.is_read === 0).length;

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    if (notifOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [notifOpen]);

  async function handleAction(n: NotificationItem, action: 'accept' | 'decline') {
    setBusyId(n.id);
    try {
      await onRespondNotification(n, action);
    } finally {
      setBusyId(null);
    }
  }

  const navItems: Array<{ id: ActiveTab; label: string; count?: number }> = [
    { id: 'feed', label: 'Feed' },
    { id: 'people', label: 'People' },
    { id: 'groups', label: 'Groups' },
    { id: 'messages', label: 'Messages', count: unreadMessages },
    { id: 'profile', label: 'Profile' },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-neutral-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-15 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('feed')}
          className="font-display text-xl font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Commons
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav aria-label="Primary" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'profile') {
                    onOpenProfile(currentUser.id);
                  } else {
                    onSelectTab(item.id);
                  }
                }}
                className={`relative py-4 text-sm font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                  isActive
                    ? 'text-neutral-950'
                    : 'text-neutral-600 hover:text-neutral-950'
                }`}
              >
                <span>{item.label}</span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span
                    title={`${item.count} unread messages`}
                    className="font-mono text-[11px] font-semibold text-[#1D4ED8] tabular-nums"
                  >
                    ({item.count})
                  </span>
                )}
                {isActive && (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#1D4ED8]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Global Notifications & Always-available Logout */}
        <div className="flex items-center gap-3 shrink-0" ref={drawerRef}>
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label="Open notifications"
              className={`relative h-9 px-3 rounded-lg border text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                notifOpen || unreadNotifications > 0
                  ? 'border-neutral-300 bg-neutral-50 text-neutral-900'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
              }`}
            >
              <Bell className="w-4 h-4" />
              <span className="hidden sm:inline">Notifications</span>
              {unreadNotifications > 0 && (
                <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                  {unreadNotifications}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-neutral-200 rounded-xl shadow-lg overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-neutral-200 flex items-center justify-between">
                  <span className="font-display text-sm font-semibold text-neutral-900">
                    Notifications
                  </span>
                  {unreadNotifications > 0 && (
                    <button
                      type="button"
                      onClick={() => void onMarkAllRead()}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-neutral-100">
                  {notifications.length === 0 ? (
                    <div className="px-4 py-8 text-center text-sm text-neutral-500">
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const isActionable =
                        n.status === 'pending' &&
                        (n.type === 'follow_request' ||
                          n.type === 'group_invite' ||
                          n.type === 'group_join_request');

                      return (
                        <div
                          key={n.id}
                          className={`px-4 py-3.5 transition-colors ${
                            n.is_read === 0 ? 'bg-amber-50/40' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                onOpenProfile(n.actor_id);
                              }}
                              className="shrink-0 mt-0.5"
                            >
                              <Avatar
                                src={n.actor_avatar}
                                firstName={n.actor_first_name}
                                lastName={n.actor_last_name}
                                size="sm"
                              />
                            </button>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-neutral-800 leading-snug">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNotifOpen(false);
                                    onOpenProfile(n.actor_id);
                                  }}
                                  className="font-semibold text-neutral-950 hover:underline"
                                >
                                  {n.actor_first_name} {n.actor_last_name}
                                </button>{' '}
                                {n.message}
                              </p>
                              <div className="mt-1 flex items-center gap-2 text-xs text-neutral-500 font-mono tabular-nums">
                                <span>{formatRelativeTime(n.created_at)}</span>
                                {n.status === 'accepted' && <span>· Accepted</span>}
                                {n.status === 'declined' && <span>· Declined</span>}
                              </div>

                              {isActionable && (
                                <div className="mt-2.5 flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={busyId === n.id}
                                    onClick={() => void handleAction(n, 'accept')}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md flex items-center gap-1 transition-colors disabled:opacity-50"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Accept
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === n.id}
                                    onClick={() => void handleAction(n, 'decline')}
                                    className="px-3 py-1.5 text-xs font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md flex items-center gap-1 transition-colors disabled:opacity-50"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    Decline
                                  </button>
                                </div>
                              )}

                              {n.type === 'group_event' && n.entity_id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setNotifOpen(false);
                                    onOpenGroup(n.entity_id!);
                                  }}
                                  className="mt-2 text-xs font-medium text-[#1D4ED8] hover:underline"
                                >
                                  View group event
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => void onLogout()}
            className="h-9 px-3 rounded-lg text-sm font-medium text-neutral-600 hover:text-neutral-950 hover:bg-neutral-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden md:inline">Log out</span>
          </button>
        </div>
      </div>
    </header>
  );
}

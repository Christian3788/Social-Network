import { useCallback, useEffect, useState } from 'react';
import { MessageSquare, Search, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { DirectoryUser, User } from '../types';
import { Avatar } from './Avatar';

interface PeopleViewProps {
  currentUser: User;
  onlineUserIds: string[];
  onOpenProfile: (userId: string) => void;
  onStartChat: (userId: string) => void;
}

export function PeopleView({
  currentUser,
  onlineUserIds,
  onOpenProfile,
  onStartChat,
}: PeopleViewProps) {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const data = await apiRequest<{ users: DirectoryUser[] }>(
        `/api/users${q ? `?q=${encodeURIComponent(q)}` : ''}`
      );
      setUsers(data.users);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadUsers(query.trim());
    }, 150);
    return () => clearTimeout(timer);
  }, [query, loadUsers]);

  async function handleFollow(target: DirectoryUser) {
    setBusyId(target.id);
    try {
      const res = await apiRequest<{ status: 'pending' | 'accepted' }>(
        `/api/users/${target.id}/follow`,
        { method: 'POST' }
      );
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? {
                ...u,
                follow_status: res.status,
                followers_count:
                  res.status === 'accepted' ? u.followers_count + 1 : u.followers_count,
              }
            : u
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleUnfollow(target: DirectoryUser) {
    setBusyId(target.id);
    try {
      await apiRequest(`/api/users/${target.id}/follow`, { method: 'DELETE' });
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id
            ? {
                ...u,
                follow_status: null,
                followers_count:
                  u.follow_status === 'accepted'
                    ? Math.max(0, u.followers_count - 1)
                    : u.followers_count,
              }
            : u
        )
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950">People</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Follow public profiles immediately or send follow requests to private accounts.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or nickname..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white border border-neutral-200 rounded-xl p-5 h-32 animate-pulse" />
          ))}
        </div>
      ) : users.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
          No members match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {users.map((u) => {
            const isSelf = u.id === currentUser.id;
            const canChat =
              !isSelf && (u.follow_status === 'accepted' || u.followed_by_status === 'accepted');
            const isOnline = onlineUserIds.includes(u.id);

            return (
              <div
                key={u.id}
                className="bg-white border border-neutral-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <button type="button" onClick={() => onOpenProfile(u.id)} className="shrink-0">
                    <Avatar
                      src={u.avatar}
                      firstName={u.first_name}
                      lastName={u.last_name}
                      size="md"
                      online={isOnline}
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(u.id)}
                        className="font-display text-base font-semibold text-neutral-950 hover:underline truncate"
                      >
                        {u.first_name} {u.last_name}
                      </button>
                      {u.nickname && (
                        <span className="text-xs text-neutral-500">@{u.nickname}</span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-neutral-500 flex items-center gap-1.5 flex-wrap">
                      <span>{u.is_public ? 'Public profile' : 'Private profile'}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{u.followers_count} followers</span>
                      {u.followed_by_status === 'accepted' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-neutral-700 font-medium">Follows you</span>
                        </>
                      )}
                    </div>
                    {u.about_me && (
                      <p className="mt-2 text-sm text-neutral-600 line-clamp-2">{u.about_me}</p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(u.id)}
                    className="text-xs font-medium text-neutral-600 hover:text-neutral-950"
                  >
                    View profile
                  </button>

                  {!isSelf && (
                    <div className="flex items-center gap-2">
                      {canChat && (
                        <button
                          type="button"
                          onClick={() => onStartChat(u.id)}
                          className="h-8 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Message
                        </button>
                      )}

                      {u.follow_status === 'accepted' ? (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleUnfollow(u)}
                          className="h-8 px-3 rounded-lg border border-neutral-300 hover:border-red-300 hover:text-red-700 text-xs font-medium text-neutral-700 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                          Unfollow
                        </button>
                      ) : u.follow_status === 'pending' ? (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleUnfollow(u)}
                          className="h-8 px-3 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Requested
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() => void handleFollow(u)}
                          className="h-8 px-3 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          {u.is_public ? 'Follow' : 'Request Follow'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

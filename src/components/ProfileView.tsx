import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Calendar,
  Globe,
  Lock,
  Mail,
  MessageSquare,
  Pencil,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { apiRequest, formatBirthDate, formatRelativeTime } from '../lib/api';
import type { ProfilePayload, User } from '../types';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface ProfileViewProps {
  userId: string;
  currentUser: User;
  onlineUserIds: string[];
  onCurrentUserUpdated: (user: User) => void;
  onOpenProfile: (userId: string) => void;
  onOpenGroup: (groupId: string) => void;
  onStartChat: (userId: string) => void;
}

export function ProfileView({
  userId,
  currentUser,
  onlineUserIds,
  onCurrentUserUpdated,
  onOpenProfile,
  onOpenGroup,
  onStartChat,
}: ProfileViewProps) {
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'posts' | 'activity' | 'followers' | 'following'>('posts');
  const [editing, setEditing] = useState(false);
  const [nickname, setNickname] = useState('');
  const [aboutMe, setAboutMe] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await apiRequest<ProfilePayload>(`/api/users/${userId}`);
      setData(payload);
      setNickname(payload.profile.nickname || '');
      setAboutMe(payload.profile.about_me || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load profile');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadProfile();
    setTab('posts');
    setEditing(false);
  }, [loadProfile]);

  async function handleTogglePrivacy() {
    if (!data || !data.is_owner) return;
    const nextPublic = data.profile.is_public === 1 ? 0 : 1;
    setSaving(true);
    try {
      const res = await apiRequest<{ user: User }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ is_public: nextPublic }),
      });
      onCurrentUserUpdated(res.user);
      setData((prev) =>
        prev ? { ...prev, profile: { ...prev.profile, is_public: res.user.is_public } } : prev
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdits(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('nickname', nickname);
      fd.append('about_me', aboutMe);
      if (avatarFile) fd.append('avatar', avatarFile);

      const res = await apiRequest<{ user: User }>('/api/users/me', {
        method: 'PATCH',
        body: fd,
      });
      onCurrentUserUpdated(res.user);
      setAvatarFile(null);
      setEditing(false);
      await loadProfile();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  }

  async function handleFollowToggle() {
    if (!data || data.is_owner) return;
    setSaving(true);
    try {
      if (data.follow_status) {
        await apiRequest(`/api/users/${data.profile.id}/follow`, { method: 'DELETE' });
      } else {
        await apiRequest(`/api/users/${data.profile.id}/follow`, { method: 'POST' });
      }
      await loadProfile();
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-white border border-neutral-200 rounded-xl p-8 h-52 animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-white border border-neutral-200 rounded-xl p-8 text-center text-sm text-neutral-600">
          {error || 'Profile not found.'}
        </div>
      </div>
    );
  }

  const p = data.profile;
  const canChat =
    !data.is_owner && (data.follow_status === 'accepted' || data.followed_by_status === 'accepted');
  const isOnline = onlineUserIds.includes(p.id);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Profile Header Card */}
      <section className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
          <div className="flex items-start gap-5 min-w-0">
            <Avatar
              src={p.avatar}
              firstName={p.first_name}
              lastName={p.last_name}
              size="xl"
              online={isOnline}
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display text-2xl font-bold text-neutral-950">
                  {p.first_name} {p.last_name}
                </h1>
                {p.nickname && (
                  <span className="text-sm text-neutral-500">@{p.nickname}</span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-neutral-600 flex-wrap">
                <span className="inline-flex items-center gap-1 font-medium">
                  {p.is_public ? (
                    <>
                      <Globe className="w-3.5 h-3.5 text-emerald-700" />
                      Public profile
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-700" />
                      Private profile
                    </>
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{data.followers_count} followers</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{data.following_count} following</span>
              </div>

              {data.can_view_details && p.about_me && (
                <p className="text-sm text-neutral-700 leading-relaxed pt-2 max-w-2xl">
                  {p.about_me}
                </p>
              )}

              {data.can_view_details && (
                <div className="pt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-neutral-500">
                  {p.email && (
                    <span className="inline-flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-neutral-400" />
                      {p.email}
                    </span>
                  )}
                  {p.date_of_birth && (
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                      Born {formatBirthDate(p.date_of_birth)}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {data.is_owner ? (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleTogglePrivacy()}
                  className="h-9 px-3.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-medium text-neutral-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  {p.is_public ? <Lock className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                  {p.is_public ? 'Switch to Private' : 'Switch to Public'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="h-9 px-3.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {editing ? 'Close' : 'Edit Profile'}
                </button>
              </>
            ) : (
              <>
                {canChat && (
                  <button
                    type="button"
                    onClick={() => onStartChat(p.id)}
                    className="h-9 px-3.5 rounded-lg border border-neutral-300 hover:bg-neutral-50 text-xs font-medium text-neutral-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Message
                  </button>
                )}

                {data.follow_status === 'accepted' ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleFollowToggle()}
                    className="h-9 px-3.5 rounded-lg border border-neutral-300 hover:border-red-300 hover:text-red-700 text-xs font-medium text-neutral-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    Unfollow
                  </button>
                ) : data.follow_status === 'pending' ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleFollowToggle()}
                    className="h-9 px-3.5 rounded-lg border border-amber-300 bg-amber-50 text-xs font-medium text-amber-800 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Cancel Request
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleFollowToggle()}
                    className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {p.is_public ? 'Follow' : 'Request to Follow'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Inline Profile Editor for Owner */}
        {data.is_owner && editing && (
          <form
            onSubmit={handleSaveEdits}
            className="mt-6 pt-6 border-t border-neutral-200 space-y-4"
          >
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">Nickname</label>
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-neutral-700 mb-1.5">
                  Update Avatar (JPEG, PNG, GIF)
                </label>
                <label className="flex items-center gap-2 px-3 py-2 border border-dashed border-neutral-300 rounded-lg text-sm text-neutral-600 hover:border-neutral-400 cursor-pointer">
                  <Upload className="w-4 h-4 text-neutral-500 shrink-0" />
                  <span className="truncate">{avatarFile ? avatarFile.name : 'Choose new photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif"
                    className="hidden"
                    onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1.5">About me</label>
              <textarea
                rows={3}
                value={aboutMe}
                onChange={(e) => setAboutMe(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Private Profile Gate vs Full Profile Sections */}
      {!data.can_view_details ? (
        <section className="bg-white border border-neutral-200 rounded-xl p-10 text-center space-y-2">
          <Lock className="w-6 h-6 text-neutral-400 mx-auto" />
          <h2 className="font-display text-base font-semibold text-neutral-900">
            This profile is private
          </h2>
          <p className="text-sm text-neutral-500 max-w-md mx-auto">
            Follow {p.first_name} and wait for approval to see their full information, activity, posts, followers, and following list.
          </p>
        </section>
      ) : (
        <>
          {/* Profile Section Tabs */}
          <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg w-fit">
            {(
              [
                { id: 'posts', label: `Posts (${data.posts.length})` },
                { id: 'activity', label: `Activity (${data.activity.length})` },
                { id: 'followers', label: `Followers (${data.followers.length})` },
                { id: 'following', label: `Following (${data.following.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  tab === t.id
                    ? 'bg-white text-neutral-950 shadow-xs'
                    : 'text-neutral-600 hover:text-neutral-900'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'posts' && (
            <div className="space-y-5">
              {data.posts.length === 0 ? (
                <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
                  No visible posts yet.
                </div>
              ) : (
                data.posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onOpenProfile={onOpenProfile}
                    onPostUpdated={(updated) =>
                      setData((prev) =>
                        prev
                          ? {
                              ...prev,
                              posts: prev.posts.map((item) =>
                                item.id === updated.id ? updated : item
                              ),
                            }
                          : prev
                      )
                    }
                  />
                ))
              )}
            </div>
          )}

          {tab === 'activity' && (
            <div className="bg-white border border-neutral-200 rounded-xl divide-y divide-neutral-100">
              {data.activity.length === 0 ? (
                <div className="p-10 text-center text-sm text-neutral-500">
                  No recent activity recorded.
                </div>
              ) : (
                data.activity.map((act) => (
                  <div
                    key={act.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm text-neutral-800 truncate">{act.summary}</p>
                      {act.group_id && (
                        <button
                          type="button"
                          onClick={() => onOpenGroup(act.group_id!)}
                          className="text-xs font-medium text-[#1D4ED8] hover:underline mt-0.5"
                        >
                          Open group
                        </button>
                      )}
                    </div>
                    <span className="font-mono text-xs text-neutral-500 tabular-nums whitespace-nowrap shrink-0">
                      {formatRelativeTime(act.created_at)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {(tab === 'followers' || tab === 'following') && (
            <div className="bg-white border border-neutral-200 rounded-xl divide-y divide-neutral-100">
              {(tab === 'followers' ? data.followers : data.following).length === 0 ? (
                <div className="p-10 text-center text-sm text-neutral-500">
                  {tab === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
                </div>
              ) : (
                (tab === 'followers' ? data.followers : data.following).map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => onOpenProfile(person.id)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        src={person.avatar}
                        firstName={person.first_name}
                        lastName={person.last_name}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-neutral-900 truncate">
                          {person.first_name} {person.last_name}
                        </p>
                        <p className="text-xs text-neutral-500 truncate">
                          {person.nickname ? `@${person.nickname} · ` : ''}
                          {person.is_public ? 'Public' : 'Private'}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#1D4ED8] whitespace-nowrap shrink-0">
                      View profile
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Globe, Image as ImageIcon, Lock, Users, X } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { DirectoryUser, GroupSummary, PostItem, PostPrivacy, User } from '../types';
import { Avatar } from './Avatar';
import { PostCard } from './PostCard';

interface FeedViewProps {
  currentUser: User;
  onOpenProfile: (userId: string) => void;
  onOpenGroup: (groupId: string) => void;
  onSelectTab: (tab: 'people' | 'groups' | 'messages') => void;
}

interface SimpleFollower {
  id: string;
  first_name: string;
  last_name: string;
  avatar: string;
  nickname: string;
}

export function FeedView({
  currentUser,
  onOpenProfile,
  onOpenGroup,
  onSelectTab,
}: FeedViewProps) {
  const [filter, setFilter] = useState<'all' | 'following'>('all');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [myFollowers, setMyFollowers] = useState<SimpleFollower[]>([]);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [suggestions, setSuggestions] = useState<DirectoryUser[]>([]);

  // Composer state
  const [content, setContent] = useState('');
  const [privacy, setPrivacy] = useState<PostPrivacy>('public');
  const [selectedViewers, setSelectedViewers] = useState<string[]>([]);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState('');
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState('');

  const loadFeed = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ posts: PostItem[] }>(`/api/posts?filter=${filter}`);
      setPosts(data.posts);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  const loadRailData = useCallback(async () => {
    try {
      const [flwRes, grpRes, usrRes] = await Promise.all([
        apiRequest<{ followers: SimpleFollower[] }>('/api/followers/my-followers'),
        apiRequest<{ groups: GroupSummary[] }>('/api/groups'),
        apiRequest<{ users: DirectoryUser[] }>('/api/users'),
      ]);
      setMyFollowers(flwRes.followers);
      setGroups(grpRes.groups.filter((g) => g.membership_status === 'accepted'));
      setSuggestions(
        usrRes.users
          .filter((u) => u.id !== currentUser.id && !u.follow_status)
          .slice(0, 4)
      );
    } catch {
      // ignore rail fetch issues
    }
  }, [currentUser.id]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    void loadRailData();
  }, [loadRailData]);

  function handleSelectImage(file: File | null) {
    setImageFile(file);
    if (!file) {
      setImagePreview('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImagePreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function toggleViewer(id: string) {
    setSelectedViewers((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreatePost(e: FormEvent) {
    e.preventDefault();
    if (!content.trim() && !imageFile) return;
    if (privacy === 'private' && selectedViewers.length === 0) {
      setComposerError('Choose at least one follower for a private post.');
      return;
    }

    setComposerError('');
    setPosting(true);
    try {
      const fd = new FormData();
      fd.append('content', content.trim());
      fd.append('privacy', privacy);
      if (privacy === 'private') {
        fd.append('allowed_viewer_ids', JSON.stringify(selectedViewers));
      }
      if (imageFile) {
        fd.append('image', imageFile);
      }

      const data = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: fd,
      });

      setPosts((prev) => [data.post, ...prev]);
      setContent('');
      setPrivacy('public');
      setSelectedViewers([]);
      setImageFile(null);
      setImagePreview('');
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Unable to publish post');
    } finally {
      setPosting(false);
    }
  }

  async function handleQuickFollow(targetId: string) {
    try {
      await apiRequest(`/api/users/${targetId}/follow`, { method: 'POST' });
      setSuggestions((prev) => prev.filter((u) => u.id !== targetId));
    } catch {
      // ignore
    }
  }

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar Rail */}
      <aside className="hidden lg:block lg:col-span-3 space-y-5 sticky top-20">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <button
            type="button"
            onClick={() => onOpenProfile(currentUser.id)}
            className="flex items-center gap-3 text-left w-full group"
          >
            <Avatar
              src={currentUser.avatar}
              firstName={currentUser.first_name}
              lastName={currentUser.last_name}
              size="md"
            />
            <div className="min-w-0">
              <p className="font-display text-sm font-semibold text-neutral-950 group-hover:underline truncate">
                {currentUser.first_name} {currentUser.last_name}
              </p>
              <p className="text-xs text-neutral-500 truncate">
                {currentUser.is_public ? 'Public profile' : 'Private profile'}
                {currentUser.nickname ? ` · @${currentUser.nickname}` : ''}
              </p>
            </div>
          </button>
          {currentUser.about_me && (
            <p className="mt-3 text-xs text-neutral-600 leading-relaxed line-clamp-3">
              {currentUser.about_me}
            </p>
          )}
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-semibold text-neutral-900">Your Groups</h2>
            <button
              type="button"
              onClick={() => onSelectTab('groups')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              Browse
            </button>
          </div>
          {groups.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Join or create a group to share member-only posts, events, and chats.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {groups.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => onOpenGroup(g.id)}
                    className="w-full text-left group"
                  >
                    <p className="text-sm font-medium text-neutral-900 group-hover:text-[#1D4ED8] truncate">
                      {g.title}
                    </p>
                    <p className="text-xs text-neutral-500 font-mono tabular-nums">
                      {g.members_count} {g.members_count === 1 ? 'member' : 'members'}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      {/* Center Main Feed */}
      <main className="lg:col-span-6 space-y-5">
        {/* Post Composer */}
        <section className="bg-white border border-neutral-200 rounded-xl p-5">
          <form onSubmit={handleCreatePost} className="space-y-4">
            <div className="flex items-start gap-3">
              <Avatar
                src={currentUser.avatar}
                firstName={currentUser.first_name}
                lastName={currentUser.last_name}
                size="md"
              />
              <textarea
                rows={3}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={`Share an update, ${currentUser.first_name}...`}
                className="flex-1 text-[15px] text-neutral-900 placeholder:text-neutral-400 bg-transparent border-0 focus:outline-none resize-none pt-1"
              />
            </div>

            {imagePreview && (
              <div className="relative rounded-lg overflow-hidden border border-neutral-200">
                <img
                  src={imagePreview}
                  alt="Post upload preview"
                  className="w-full max-h-72 object-cover"
                />
                <button
                  type="button"
                  onClick={() => handleSelectImage(null)}
                  aria-label="Remove attached image"
                  className="absolute top-2 right-2 w-7 h-7 rounded-full bg-neutral-900/80 text-white flex items-center justify-center hover:bg-neutral-900"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Specific followers selector when privacy is 'private' */}
            {privacy === 'private' && (
              <div className="pt-3 border-t border-neutral-100 space-y-2">
                <p className="text-xs font-medium text-neutral-700">
                  Choose followers who can see this private post:
                </p>
                {myFollowers.length === 0 ? (
                  <p className="text-xs text-neutral-500">
                    You do not have any followers yet. Switch privacy or invite people to follow you.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto">
                    {myFollowers.map((f) => {
                      const checked = selectedViewers.includes(f.id);
                      return (
                        <label
                          key={f.id}
                          className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#1D4ED8] bg-blue-50/40 text-neutral-900'
                              : 'border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleViewer(f.id)}
                            className="accent-[#1D4ED8]"
                          />
                          <Avatar
                            src={f.avatar}
                            firstName={f.first_name}
                            lastName={f.last_name}
                            size="xs"
                          />
                          <span className="truncate font-medium">
                            {f.first_name} {f.last_name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {composerError && <p className="text-xs text-red-600">{composerError}</p>}

            <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <label className="h-9 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-700 flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap shrink-0">
                  <ImageIcon className="w-4 h-4 text-neutral-500" />
                  <span>Photo / GIF</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/gif"
                    className="hidden"
                    onChange={(e) => handleSelectImage(e.target.files?.[0] || null)}
                  />
                </label>

                <div className="flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setPrivacy('public')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      privacy === 'public'
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    Public
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrivacy('almost_private')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      privacy === 'almost_private'
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    Followers
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrivacy('private')}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      privacy === 'private'
                        ? 'bg-white text-neutral-900 shadow-xs'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Private
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={posting || (!content.trim() && !imageFile)}
                className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {posting ? 'Publishing...' : 'Publish'}
              </button>
            </div>
          </form>
        </section>

        {/* Feed Filter Bar */}
        <div className="flex items-center justify-between">
          <h1 className="font-display text-lg font-semibold text-neutral-900">Feed</h1>
          <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === 'all'
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              All Posts
            </button>
            <button
              type="button"
              onClick={() => setFilter('following')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === 'following'
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              Following
            </button>
          </div>
        </div>

        {/* Feed Stream */}
        {loading ? (
          <div className="space-y-4">
            {[1, 2].map((n) => (
              <div key={n} className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3 animate-pulse">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-neutral-200" />
                  <div className="space-y-2">
                    <div className="h-3.5 w-32 bg-neutral-200 rounded" />
                    <div className="h-3 w-20 bg-neutral-100 rounded" />
                  </div>
                </div>
                <div className="h-4 w-full bg-neutral-100 rounded" />
                <div className="h-4 w-3/4 bg-neutral-100 rounded" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center">
            <p className="font-display text-base font-semibold text-neutral-900">
              No posts to show yet
            </p>
            <p className="text-sm text-neutral-500 mt-1">
              Publish your first update above or follow more people to fill your feed.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onOpenProfile={onOpenProfile}
                onPostUpdated={(updated) =>
                  setPosts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
                }
              />
            ))}
          </div>
        )}
      </main>

      {/* Right Rail */}
      <aside className="hidden lg:block lg:col-span-3 space-y-5 sticky top-20">
        <div className="bg-white border border-neutral-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3.5">
            <h2 className="font-display text-sm font-semibold text-neutral-900">People to follow</h2>
            <button
              type="button"
              onClick={() => onSelectTab('people')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline"
            >
              See all
            </button>
          </div>

          {suggestions.length === 0 ? (
            <p className="text-xs text-neutral-500">
              You are already connected with everyone in the directory.
            </p>
          ) : (
            <div className="space-y-3.5">
              {suggestions.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenProfile(u.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left group"
                  >
                    <Avatar
                      src={u.avatar}
                      firstName={u.first_name}
                      lastName={u.last_name}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-neutral-900 group-hover:underline truncate">
                        {u.first_name} {u.last_name}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">
                        {u.is_public ? 'Public' : 'Private'}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleQuickFollow(u.id)}
                    className="px-3 py-1.5 text-xs font-medium text-neutral-800 border border-neutral-300 hover:bg-neutral-50 rounded-md whitespace-nowrap shrink-0 transition-colors"
                  >
                    {u.is_public ? 'Follow' : 'Request'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-neutral-200 rounded-xl p-5 space-y-2">
          <h2 className="font-display text-sm font-semibold text-neutral-900">Real-time chat</h2>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Message anyone you follow or who follows you, or open your group chat rooms for instant conversation.
          </p>
          <button
            type="button"
            onClick={() => onSelectTab('messages')}
            className="mt-2 inline-flex text-xs font-medium text-[#1D4ED8] hover:underline"
          >
            Open Messages
          </button>
        </div>
      </aside>
    </div>
  );
}

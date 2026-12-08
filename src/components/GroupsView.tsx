import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Image as ImageIcon,
  Plus,
  Search,
  Send,
  UserPlus,
  X,
} from 'lucide-react';
import { apiRequest, formatEventTime, formatRelativeTime } from '../lib/api';
import type { ChatMessage, GroupEvent, GroupSummary, PostItem, User } from '../types';
import { Avatar } from './Avatar';
import { EmojiPicker } from './EmojiPicker';
import { PostCard } from './PostCard';

interface GroupDetailPayload {
  group: GroupSummary & { creator_avatar?: string };
  is_member: boolean;
  members: Array<{
    id: string;
    first_name: string;
    last_name: string;
    avatar: string;
    nickname: string;
    role: 'creator' | 'member';
    joined_at: string;
  }>;
  pending_requests: Array<{
    id: string;
    first_name: string;
    last_name: string;
    avatar: string;
    nickname: string;
    created_at: string;
  }>;
  invitable_users: Array<{
    id: string;
    first_name: string;
    last_name: string;
    avatar: string;
    nickname: string;
  }>;
  posts: PostItem[];
  events: GroupEvent[];
  messages: ChatMessage[];
}

interface GroupsViewProps {
  currentUser: User;
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string | null) => void;
  onOpenProfile: (userId: string) => void;
  onSendGroupMessage: (groupId: string, content: string) => void;
  incomingGroupMessage: ChatMessage | null;
}

export function GroupsView({
  currentUser,
  selectedGroupId,
  onSelectGroup,
  onOpenProfile,
  onSendGroupMessage,
  incomingGroupMessage,
}: GroupsViewProps) {
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [filter, setFilter] = useState<'all' | 'mine'>('all');
  const [search, setSearch] = useState('');
  const [loadingList, setLoadingList] = useState(true);

  // Create group state
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [listError, setListError] = useState('');

  // Selected group detail state
  const [detail, setDetail] = useState<GroupDetailPayload | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [subTab, setSubTab] = useState<'posts' | 'events' | 'chat' | 'members'>('posts');

  // Group post composer
  const [postText, setPostText] = useState('');
  const [postImage, setPostImage] = useState<File | null>(null);
  const [postPreview, setPostPreview] = useState('');
  const [posting, setPosting] = useState(false);

  // Event composer
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evTime, setEvTime] = useState('');
  const [creatingEvent, setCreatingEvent] = useState(false);

  // Group chat input
  const [chatInput, setChatInput] = useState('');
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const loadGroups = useCallback(async () => {
    setLoadingList(true);
    try {
      const data = await apiRequest<{ groups: GroupSummary[] }>('/api/groups');
      setGroups(data.groups);
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadDetail = useCallback(async (gid: string) => {
    setLoadingDetail(true);
    try {
      const data = await apiRequest<GroupDetailPayload>(`/api/groups/${gid}`);
      setDetail(data);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (selectedGroupId) {
      void loadDetail(selectedGroupId);
      setSubTab('posts');
    } else {
      setDetail(null);
    }
  }, [selectedGroupId, loadDetail]);

  // Append incoming WebSocket group messages idempotently
  useEffect(() => {
    if (!incomingGroupMessage || !selectedGroupId) return;
    if (incomingGroupMessage.group_id !== selectedGroupId) return;

    setDetail((prev) => {
      if (!prev) return prev;
      if (prev.messages.some((m) => m.id === incomingGroupMessage.id)) return prev;
      return {
        ...prev,
        messages: [...prev.messages, incomingGroupMessage],
      };
    });
  }, [incomingGroupMessage, selectedGroupId]);

  useEffect(() => {
    if (subTab === 'chat') {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [detail?.messages.length, subTab]);

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newDesc.trim()) return;
    setCreatingGroup(true);
    setListError('');
    try {
      const data = await apiRequest<{ group: GroupSummary }>('/api/groups', {
        method: 'POST',
        body: JSON.stringify({ title: newTitle.trim(), description: newDesc.trim() }),
      });
      setGroups((prev) => [data.group, ...prev]);
      setNewTitle('');
      setNewDesc('');
      setShowCreate(false);
      onSelectGroup(data.group.id);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'Unable to create group');
    } finally {
      setCreatingGroup(false);
    }
  }

  async function handleRequestJoin(groupId: string) {
    await apiRequest(`/api/groups/${groupId}/request`, { method: 'POST' });
    await loadGroups();
    if (selectedGroupId === groupId) await loadDetail(groupId);
  }

  async function handleRespondInvite(groupId: string, action: 'accept' | 'decline') {
    await apiRequest(`/api/groups/${groupId}/invitation/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    await loadGroups();
    if (selectedGroupId === groupId) await loadDetail(groupId);
  }

  async function handleRespondJoinRequest(groupId: string, requesterId: string, action: 'accept' | 'decline') {
    await apiRequest(`/api/groups/${groupId}/requests/${requesterId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
    await loadDetail(groupId);
  }

  async function handleInviteUser(groupId: string, userId: string) {
    await apiRequest(`/api/groups/${groupId}/invite`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    });
    await loadDetail(groupId);
  }

  function handleSelectPostImage(file: File | null) {
    setPostImage(file);
    if (!file) {
      setPostPreview('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPostPreview(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleCreateGroupPost(e: FormEvent) {
    e.preventDefault();
    if (!selectedGroupId || (!postText.trim() && !postImage)) return;
    setPosting(true);
    try {
      const fd = new FormData();
      fd.append('content', postText.trim());
      fd.append('group_id', selectedGroupId);
      if (postImage) fd.append('image', postImage);

      const res = await apiRequest<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: fd,
      });
      setDetail((prev) => (prev ? { ...prev, posts: [res.post, ...prev.posts] } : prev));
      setPostText('');
      setPostImage(null);
      setPostPreview('');
    } finally {
      setPosting(false);
    }
  }

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    if (!selectedGroupId || !evTitle.trim() || !evDesc.trim() || !evTime) return;
    setCreatingEvent(true);
    try {
      await apiRequest(`/api/groups/${selectedGroupId}/events`, {
        method: 'POST',
        body: JSON.stringify({
          title: evTitle.trim(),
          description: evDesc.trim(),
          event_time: evTime,
        }),
      });
      setEvTitle('');
      setEvDesc('');
      setEvTime('');
      await loadDetail(selectedGroupId);
    } finally {
      setCreatingEvent(false);
    }
  }

  async function handleRsvp(eventId: string, response: 'going' | 'not_going') {
    await apiRequest(`/api/events/${eventId}/respond`, {
      method: 'POST',
      body: JSON.stringify({ response }),
    });
    if (selectedGroupId) await loadDetail(selectedGroupId);
  }

  function handleSendChat(e: FormEvent) {
    e.preventDefault();
    if (!selectedGroupId || !chatInput.trim()) return;
    onSendGroupMessage(selectedGroupId, chatInput.trim());
    setChatInput('');
  }

  // ---------- GROUP DETAIL VIEW ----------
  if (selectedGroupId) {
    if (loadingDetail && !detail) {
      return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <div className="bg-white border border-neutral-200 rounded-xl p-8 h-56 animate-pulse" />
        </div>
      );
    }

    if (!detail) {
      return (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-4">
          <button
            type="button"
            onClick={() => onSelectGroup(null)}
            className="text-sm font-medium text-neutral-600 hover:text-neutral-950 inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" />
            All groups
          </button>
          <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
            Group not found.
          </div>
        </div>
      );
    }

    const g = detail.group;
    const isCreator = g.creator_id === currentUser.id;

    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <button
          type="button"
          onClick={() => onSelectGroup(null)}
          className="text-sm font-medium text-neutral-600 hover:text-neutral-950 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to all groups
        </button>

        {/* Group Banner */}
        <section className="bg-white border border-neutral-200 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-start justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-neutral-950">
              {g.title}
            </h1>
            <p className="text-sm text-neutral-600 leading-relaxed">{g.description}</p>
            <div className="pt-1 flex items-center gap-2 text-xs text-neutral-500 flex-wrap">
              <span>
                Created by {g.creator_first_name} {g.creator_last_name}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {g.members_count} {g.members_count === 1 ? 'member' : 'members'}
              </span>
              {detail.is_member && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 font-medium">
                    {isCreator ? 'Creator' : 'Member'}
                  </span>
                </>
              )}
            </div>
          </div>

          {!detail.is_member && (
            <div className="shrink-0 flex items-center gap-2">
              {g.membership_status === 'invited' ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleRespondInvite(g.id, 'accept')}
                    className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium whitespace-nowrap"
                  >
                    Accept Invitation
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRespondInvite(g.id, 'decline')}
                    className="h-9 px-4 rounded-lg border border-neutral-300 text-neutral-700 hover:bg-neutral-50 text-xs font-medium whitespace-nowrap"
                  >
                    Decline
                  </button>
                </>
              ) : g.membership_status === 'requested' ? (
                <span className="text-xs font-medium text-amber-700">
                  Join request pending creator approval
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleRequestJoin(g.id)}
                  className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium whitespace-nowrap"
                >
                  Request to Join
                </button>
              )}
            </div>
          )}
        </section>

        {!detail.is_member ? (
          <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center space-y-2">
            <h2 className="font-display text-base font-semibold text-neutral-900">
              Members-only workspace
            </h2>
            <p className="text-sm text-neutral-500 max-w-md mx-auto">
              Posts, events, and the group chat room are visible exclusively to accepted group members.
            </p>
          </div>
        ) : (
          <>
            {/* Group Workspace Tabs */}
            <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg w-fit overflow-x-auto">
              {(
                [
                  { id: 'posts', label: `Posts (${detail.posts.length})` },
                  { id: 'events', label: `Events (${detail.events.length})` },
                  { id: 'chat', label: 'Group Chat' },
                  {
                    id: 'members',
                    label: `Members (${detail.members.length})${
                      detail.pending_requests.length > 0
                        ? ` · ${detail.pending_requests.length} pending`
                        : ''
                    }`,
                  },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    subTab === t.id
                      ? 'bg-white text-neutral-950 shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* SUBTAB: POSTS */}
            {subTab === 'posts' && (
              <div className="max-w-2xl space-y-5">
                <form
                  onSubmit={handleCreateGroupPost}
                  className="bg-white border border-neutral-200 rounded-xl p-5 space-y-3"
                >
                  <textarea
                    rows={3}
                    value={postText}
                    onChange={(e) => setPostText(e.target.value)}
                    placeholder={`Share a post with ${g.title}...`}
                    className="w-full text-sm text-neutral-900 placeholder:text-neutral-400 bg-transparent border-0 focus:outline-none resize-none"
                  />
                  {postPreview && (
                    <div className="relative inline-block">
                      <img
                        src={postPreview}
                        alt="Group post preview"
                        className="max-h-56 rounded-lg border border-neutral-200 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleSelectPostImage(null)}
                        aria-label="Remove image"
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-neutral-900/80 text-white flex items-center justify-center"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                  <div className="pt-3 border-t border-neutral-100 flex items-center justify-between">
                    <label className="h-9 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 text-xs font-medium text-neutral-700 flex items-center gap-1.5 cursor-pointer">
                      <ImageIcon className="w-4 h-4 text-neutral-500" />
                      Photo / GIF
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/gif"
                        className="hidden"
                        onChange={(e) => handleSelectPostImage(e.target.files?.[0] || null)}
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={posting || (!postText.trim() && !postImage)}
                      className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium disabled:opacity-40"
                    >
                      {posting ? 'Posting...' : 'Post to group'}
                    </button>
                  </div>
                </form>

                {detail.posts.length === 0 ? (
                  <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
                    No group posts yet. Start the conversation above.
                  </div>
                ) : (
                  detail.posts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      hidePrivacyLabel
                      onOpenProfile={onOpenProfile}
                      onPostUpdated={(updated) =>
                        setDetail((prev) =>
                          prev
                            ? {
                                ...prev,
                                posts: prev.posts.map((p) => (p.id === updated.id ? updated : p)),
                              }
                            : prev
                        )
                      }
                    />
                  ))
                )}
              </div>
            )}

            {/* SUBTAB: EVENTS */}
            {subTab === 'events' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <form
                  onSubmit={handleCreateEvent}
                  className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl p-5 space-y-4"
                >
                  <div>
                    <h2 className="font-display text-base font-semibold text-neutral-950">
                      Create Group Event
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      All group members receive an instant notification.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">Title</label>
                    <input
                      type="text"
                      required
                      value={evTitle}
                      onChange={(e) => setEvTitle(e.target.value)}
                      placeholder="Sunday Sketch Walk"
                      className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Day & Time
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={evTime}
                      onChange={(e) => setEvTime(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 mb-1">
                      Description
                    </label>
                    <textarea
                      rows={3}
                      required
                      value={evDesc}
                      onChange={(e) => setEvDesc(e.target.value)}
                      placeholder="Location, what to bring, schedule..."
                      className="w-full px-3 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={creatingEvent}
                    className="w-full h-9 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium disabled:opacity-50"
                  >
                    {creatingEvent ? 'Creating...' : 'Create Event'}
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-4">
                  {detail.events.length === 0 ? (
                    <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
                      No upcoming events in this group yet.
                    </div>
                  ) : (
                    detail.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="bg-white border border-neutral-200 rounded-xl p-5 space-y-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs text-[#1D4ED8] font-mono tabular-nums font-medium">
                            <Calendar className="w-3.5 h-3.5" />
                            <span>{formatEventTime(ev.event_time)}</span>
                          </div>
                          <h3 className="font-display text-lg font-semibold text-neutral-950">
                            {ev.title}
                          </h3>
                          <p className="text-sm text-neutral-600 leading-relaxed">
                            {ev.description}
                          </p>
                          <p className="text-xs text-neutral-500 pt-1">
                            Hosted by {ev.creator_first_name} {ev.creator_last_name}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRsvp(ev.id, 'going')}
                              className={`h-8 px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                ev.my_response === 'going'
                                  ? 'bg-emerald-700 text-white'
                                  : 'border border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                              }`}
                            >
                              Going ({ev.going.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRsvp(ev.id, 'not_going')}
                              className={`h-8 px-3.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                                ev.my_response === 'not_going'
                                  ? 'bg-neutral-800 text-white'
                                  : 'border border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                              }`}
                            >
                              Not going ({ev.not_going.length})
                            </button>
                          </div>

                          {ev.going.length > 0 && (
                            <span className="text-xs text-neutral-500">
                              Going:{' '}
                              {ev.going.map((m) => `${m.first_name} ${m.last_name}`).join(', ')}
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* SUBTAB: GROUP CHAT */}
            {subTab === 'chat' && (
              <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden flex flex-col h-[540px]">
                <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
                  <div>
                    <h2 className="font-display text-sm font-semibold text-neutral-950">
                      {g.title} Chat Room
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Live WebSocket room shared with all accepted members
                    </p>
                  </div>
                  <span className="font-mono text-xs text-neutral-500 tabular-nums">
                    {detail.members.length} members
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-4">
                  {detail.messages.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-sm text-neutral-500">
                      No messages yet. Say hello to the group.
                    </div>
                  ) : (
                    detail.messages.map((m) => {
                      const mine = m.sender_id === currentUser.id;
                      return (
                        <div
                          key={m.id}
                          className={`flex items-start gap-2.5 ${mine ? 'flex-row-reverse' : ''}`}
                        >
                          <Avatar
                            src={m.avatar}
                            firstName={m.first_name}
                            lastName={m.last_name}
                            size="xs"
                          />
                          <div className={`max-w-[75%] ${mine ? 'items-end text-right' : ''}`}>
                            <div
                              className={`flex items-baseline gap-2 text-xs text-neutral-500 mb-1 ${
                                mine ? 'justify-end' : ''
                              }`}
                            >
                              <span className="font-medium text-neutral-800">
                                {mine ? 'You' : `${m.first_name} ${m.last_name}`}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums">
                                {formatRelativeTime(m.created_at)}
                              </span>
                            </div>
                            <div
                              className={`inline-block px-3.5 py-2 rounded-xl text-sm leading-relaxed text-left break-words ${
                                mine
                                  ? 'bg-[#1D4ED8] text-white'
                                  : 'bg-neutral-100 text-neutral-900'
                              }`}
                            >
                              {m.content}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatBottomRef} />
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="p-3.5 border-t border-neutral-200 flex items-center gap-2 bg-neutral-50/50"
                >
                  <EmojiPicker onSelect={(em) => setChatInput((prev) => `${prev}${em}`)} />
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Message group room..."
                    className="flex-1 h-10 px-3.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    className="h-10 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-1.5 disabled:opacity-40 shrink-0"
                  >
                    <Send className="w-4 h-4" />
                    Send
                  </button>
                </form>
              </div>
            )}

            {/* SUBTAB: MEMBERS & INVITES */}
            {subTab === 'members' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 space-y-5">
                  {isCreator && detail.pending_requests.length > 0 && (
                    <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-neutral-200">
                        <h2 className="font-display text-sm font-semibold text-neutral-950">
                          Pending Join Requests ({detail.pending_requests.length})
                        </h2>
                      </div>
                      <div className="divide-y divide-neutral-100">
                        {detail.pending_requests.map((reqUser) => (
                          <div
                            key={reqUser.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-3"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenProfile(reqUser.id)}
                              className="flex items-center gap-3 min-w-0 text-left"
                            >
                              <Avatar
                                src={reqUser.avatar}
                                firstName={reqUser.first_name}
                                lastName={reqUser.last_name}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-neutral-900 truncate">
                                  {reqUser.first_name} {reqUser.last_name}
                                </p>
                                <p className="text-xs text-neutral-500 font-mono tabular-nums">
                                  Requested {formatRelativeTime(reqUser.created_at)}
                                </p>
                              </div>
                            </button>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRespondJoinRequest(g.id, reqUser.id, 'accept')
                                }
                                className="h-8 px-3 rounded-md bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleRespondJoinRequest(g.id, reqUser.id, 'decline')
                                }
                                className="h-8 px-3 rounded-md border border-neutral-300 text-neutral-700 hover:bg-neutral-50 text-xs font-medium"
                              >
                                Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b border-neutral-200">
                      <h2 className="font-display text-sm font-semibold text-neutral-950">
                        Accepted Members ({detail.members.length})
                      </h2>
                    </div>
                    <div className="divide-y divide-neutral-100">
                      {detail.members.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onOpenProfile(m.id)}
                          className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-neutral-50 transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar
                              src={m.avatar}
                              firstName={m.first_name}
                              lastName={m.last_name}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-neutral-900 truncate">
                                {m.first_name} {m.last_name}
                              </p>
                              <p className="text-xs text-neutral-500">
                                {m.role === 'creator' ? 'Group creator' : 'Member'}
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-medium text-[#1D4ED8] shrink-0">
                            Profile
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Invite Users Panel */}
                <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-neutral-200">
                    <h2 className="font-display text-sm font-semibold text-neutral-950">
                      Invite People
                    </h2>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Invited users receive a notification to accept or decline.
                    </p>
                  </div>
                  <div className="divide-y divide-neutral-100">
                    {detail.invitable_users.length === 0 ? (
                      <div className="p-6 text-center text-xs text-neutral-500">
                        Everyone on Commons is already in or pending for this group.
                      </div>
                    ) : (
                      detail.invitable_users.map((u) => (
                        <div
                          key={u.id}
                          className="px-5 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar
                              src={u.avatar}
                              firstName={u.first_name}
                              lastName={u.last_name}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-neutral-900 truncate">
                                {u.first_name} {u.last_name}
                              </p>
                              {u.nickname && (
                                <p className="text-xs text-neutral-500 truncate">@{u.nickname}</p>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleInviteUser(g.id, u.id)}
                            className="h-8 px-3 rounded-md border border-neutral-300 hover:bg-neutral-50 text-xs font-medium text-neutral-800 flex items-center gap-1 shrink-0"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            Invite
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  // ---------- GROUPS DIRECTORY ----------
  const visibleGroups = groups.filter((g) => {
    if (filter === 'mine' && g.membership_status !== 'accepted') return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return g.title.toLowerCase().includes(q) || g.description.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-neutral-950">Groups</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Browse communities, request membership, host events, and share member-only posts and chats.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="h-9 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 w-fit"
        >
          <Plus className="w-4 h-4" />
          {showCreate ? 'Close form' : 'Create Group'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateGroup}
          className="bg-white border border-neutral-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="font-display text-base font-semibold text-neutral-950">
            Create a new group
          </h2>
          {listError && <p className="text-xs text-red-600">{listError}</p>}
          <div className="grid grid-cols-1 gap-4">
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Group title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Neighborhood Film Club"
                className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Describe what members share, discuss, and meet up for..."
                className="w-full px-3.5 py-2 text-sm border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creatingGroup}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-50"
            >
              {creatingGroup ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-neutral-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === 'all' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
            }`}
          >
            All Groups
          </button>
          <button
            type="button"
            onClick={() => setFilter('mine')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === 'mine' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600'
            }`}
          >
            My Groups
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Browse groups..."
            className="w-full pl-9 pr-3.5 py-2 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </div>
      </div>

      {loadingList ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="bg-white border border-neutral-200 rounded-xl p-6 h-40 animate-pulse" />
          ))}
        </div>
      ) : visibleGroups.length === 0 ? (
        <div className="bg-white border border-neutral-200 rounded-xl p-10 text-center text-sm text-neutral-500">
          No groups found. Create one above to get started.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleGroups.map((g) => (
            <div
              key={g.id}
              className="bg-white border border-neutral-200 rounded-xl p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onSelectGroup(g.id)}
                  className="font-display text-lg font-semibold text-neutral-950 hover:text-[#1D4ED8] text-left transition-colors"
                >
                  {g.title}
                </button>
                <p className="text-sm text-neutral-600 line-clamp-3 leading-relaxed">
                  {g.description}
                </p>
                <div className="pt-1 flex items-center gap-2 text-xs text-neutral-500 flex-wrap">
                  <span>
                    Host: {g.creator_first_name} {g.creator_last_name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {g.members_count} {g.members_count === 1 ? 'member' : 'members'}
                  </span>
                  {typeof g.events_count === 'number' && g.events_count > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {g.events_count} {g.events_count === 1 ? 'event' : 'events'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-neutral-100 flex items-center justify-between gap-3">
                {g.membership_status === 'accepted' ? (
                  <span className="text-xs font-medium text-emerald-700">
                    {g.membership_role === 'creator' ? 'Creator' : 'Joined'}
                  </span>
                ) : g.membership_status === 'invited' ? (
                  <span className="text-xs font-medium text-[#1D4ED8]">Invited to join</span>
                ) : g.membership_status === 'requested' ? (
                  <span className="text-xs font-medium text-amber-700">Request pending</span>
                ) : (
                  <span className="text-xs text-neutral-500">Approval required</span>
                )}

                <div className="flex items-center gap-2">
                  {g.membership_status === 'accepted' ? (
                    <button
                      type="button"
                      onClick={() => onSelectGroup(g.id)}
                      className="h-8 px-3.5 rounded-lg bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-medium whitespace-nowrap"
                    >
                      Open Group
                    </button>
                  ) : g.membership_status === 'invited' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRespondInvite(g.id, 'accept')}
                        className="h-8 px-3 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium"
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRespondInvite(g.id, 'decline')}
                        className="h-8 px-3 rounded-lg border border-neutral-300 text-neutral-700 text-xs font-medium"
                      >
                        Decline
                      </button>
                    </>
                  ) : g.membership_status === 'requested' ? (
                    <button
                      type="button"
                      onClick={() => onSelectGroup(g.id)}
                      className="h-8 px-3 rounded-lg border border-neutral-200 text-neutral-600 text-xs font-medium"
                    >
                      View
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleRequestJoin(g.id)}
                      className="h-8 px-3.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium whitespace-nowrap"
                    >
                      Request to Join
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

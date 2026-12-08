import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Hash, Send } from 'lucide-react';
import { apiRequest, formatRelativeTime } from '../lib/api';
import type { ChatContact, ChatMessage, GroupChatItem, User } from '../types';
import { Avatar } from './Avatar';
import { EmojiPicker } from './EmojiPicker';

interface ChatViewProps {
  currentUser: User;
  onlineUserIds: string[];
  initialTargetUserId: string | null;
  onClearInitialTarget: () => void;
  onSendPrivateMessage: (recipientId: string, content: string) => void;
  onSendGroupMessage: (groupId: string, content: string) => void;
  onMarkPeerRead: (peerId: string) => void;
  incomingPrivateMessage: ChatMessage | null;
  incomingGroupMessage: ChatMessage | null;
  onOpenProfile: (userId: string) => void;
}

type ActiveRoom =
  | { kind: 'private'; id: string }
  | { kind: 'group'; id: string }
  | null;

export function ChatView({
  currentUser,
  onlineUserIds,
  initialTargetUserId,
  onClearInitialTarget,
  onSendPrivateMessage,
  onSendGroupMessage,
  onMarkPeerRead,
  incomingPrivateMessage,
  incomingGroupMessage,
  onOpenProfile,
}: ChatViewProps) {
  const [contacts, setContacts] = useState<ChatContact[]>([]);
  const [groups, setGroups] = useState<GroupChatItem[]>([]);
  const [activeRoom, setActiveRoom] = useState<ActiveRoom>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [draft, setDraft] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadContacts = useCallback(async () => {
    setLoadingContacts(true);
    try {
      const data = await apiRequest<{ contacts: ChatContact[]; groups: GroupChatItem[] }>(
        '/api/chats/contacts'
      );
      setContacts(data.contacts);
      setGroups(data.groups);

      if (initialTargetUserId) {
        setActiveRoom({ kind: 'private', id: initialTargetUserId });
        onClearInitialTarget();
      } else if (!activeRoom) {
        if (data.contacts.length > 0) {
          setActiveRoom({ kind: 'private', id: data.contacts[0].id });
        } else if (data.groups.length > 0) {
          setActiveRoom({ kind: 'group', id: data.groups[0].id });
        }
      }
    } finally {
      setLoadingContacts(false);
    }
  }, [initialTargetUserId, onClearInitialTarget, activeRoom]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    if (initialTargetUserId) {
      setActiveRoom({ kind: 'private', id: initialTargetUserId });
      onClearInitialTarget();
    }
  }, [initialTargetUserId, onClearInitialTarget]);

  useEffect(() => {
    if (!activeRoom) return;
    let cancelled = false;
    setLoadingThread(true);

    const url =
      activeRoom.kind === 'private'
        ? `/api/chats/private/${activeRoom.id}`
        : `/api/chats/groups/${activeRoom.id}`;

    apiRequest<{ messages: ChatMessage[] }>(url)
      .then((res) => {
        if (cancelled) return;
        setMessages(res.messages);
        if (activeRoom.kind === 'private') {
          onMarkPeerRead(activeRoom.id);
          setContacts((prev) =>
            prev.map((c) => (c.id === activeRoom.id ? { ...c, unread_count: 0 } : c))
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeRoom, onMarkPeerRead]);

  // Live incoming private message via WebSocket
  useEffect(() => {
    if (!incomingPrivateMessage) return;
    const peerId =
      incomingPrivateMessage.sender_id === currentUser.id
        ? incomingPrivateMessage.recipient_id
        : incomingPrivateMessage.sender_id;

    if (activeRoom?.kind === 'private' && activeRoom.id === peerId) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === incomingPrivateMessage.id)) return prev;
        return [...prev, incomingPrivateMessage];
      });
      if (incomingPrivateMessage.sender_id !== currentUser.id && peerId) {
        onMarkPeerRead(peerId);
      }
    }

    setContacts((prev) =>
      prev.map((c) => {
        if (c.id !== peerId) return c;
        const isCurrent = activeRoom?.kind === 'private' && activeRoom.id === peerId;
        const inc =
          incomingPrivateMessage.sender_id !== currentUser.id && !isCurrent ? 1 : 0;
        return {
          ...c,
          last_message: incomingPrivateMessage.content,
          last_message_at: incomingPrivateMessage.created_at,
          unread_count: c.unread_count + inc,
        };
      })
    );
  }, [incomingPrivateMessage, activeRoom, currentUser.id, onMarkPeerRead]);

  // Live incoming group message via WebSocket
  useEffect(() => {
    if (!incomingGroupMessage) return;
    const gid = incomingGroupMessage.group_id;
    if (activeRoom?.kind === 'group' && activeRoom.id === gid) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === incomingGroupMessage.id)) return prev;
        return [...prev, incomingGroupMessage];
      });
    }
    setGroups((prev) =>
      prev.map((g) =>
        g.id === gid
          ? {
              ...g,
              last_message: incomingGroupMessage.content,
              last_message_at: incomingGroupMessage.created_at,
            }
          : g
      )
    );
  }, [incomingGroupMessage, activeRoom]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  function handleSend(e: FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !activeRoom) return;

    if (activeRoom.kind === 'private') {
      onSendPrivateMessage(activeRoom.id, trimmed);
    } else {
      onSendGroupMessage(activeRoom.id, trimmed);
    }
    setDraft('');
  }

  const activeContact =
    activeRoom?.kind === 'private'
      ? contacts.find((c) => c.id === activeRoom.id) || null
      : null;
  const activeGroup =
    activeRoom?.kind === 'group'
      ? groups.find((g) => g.id === activeRoom.id) || null
      : null;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6">
      <div className="bg-white border border-neutral-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 h-[calc(100vh-116px)] min-h-[540px]">
        {/* Conversation List Rail */}
        <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-neutral-200 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-200">
            <h1 className="font-display text-lg font-bold text-neutral-950">Messages</h1>
            <p className="text-xs text-neutral-500 mt-0.5">
              Direct chats with followers and group chat rooms
            </p>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100">
            <div className="p-3">
              <p className="px-2 pb-2 text-xs font-semibold text-neutral-500">Direct Messages</p>
              {loadingContacts ? (
                <div className="px-2 py-4 text-xs text-neutral-400">Loading contacts...</div>
              ) : contacts.length === 0 ? (
                <p className="px-2 py-3 text-xs text-neutral-500 leading-relaxed">
                  Follow someone or have them follow you to start a private conversation.
                </p>
              ) : (
                <div className="space-y-1">
                  {contacts.map((c) => {
                    const selected = activeRoom?.kind === 'private' && activeRoom.id === c.id;
                    const online = onlineUserIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveRoom({ kind: 'private', id: c.id })}
                        className={`w-full px-2.5 py-2.5 rounded-lg flex items-center gap-3 text-left transition-colors ${
                          selected ? 'bg-blue-50/70' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <Avatar
                          src={c.avatar}
                          firstName={c.first_name}
                          lastName={c.last_name}
                          size="sm"
                          online={online}
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-neutral-950 truncate">
                              {c.first_name} {c.last_name}
                            </span>
                            {c.unread_count > 0 && (
                              <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums shrink-0">
                                {c.unread_count} new
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-500 truncate mt-0.5">
                            {c.last_message || 'Start a conversation'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="p-3">
              <p className="px-2 pb-2 text-xs font-semibold text-neutral-500">Group Chat Rooms</p>
              {groups.length === 0 ? (
                <p className="px-2 py-3 text-xs text-neutral-500">
                  Join a group to access its shared chat room.
                </p>
              ) : (
                <div className="space-y-1">
                  {groups.map((g) => {
                    const selected = activeRoom?.kind === 'group' && activeRoom.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setActiveRoom({ kind: 'group', id: g.id })}
                        className={`w-full px-2.5 py-2.5 rounded-lg flex items-center gap-3 text-left transition-colors ${
                          selected ? 'bg-blue-50/70' : 'hover:bg-neutral-50'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-600 shrink-0">
                          <Hash className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-neutral-950 truncate">{g.title}</p>
                          <p className="text-xs text-neutral-500 truncate mt-0.5">
                            {g.last_message || `${g.members_count} members`}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </aside>

        {/* Active Chat Thread */}
        <section className="md:col-span-8 flex flex-col overflow-hidden bg-white">
          {!activeRoom ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <div className="space-y-1">
                <p className="font-display text-base font-semibold text-neutral-900">
                  Select a conversation
                </p>
                <p className="text-sm text-neutral-500">
                  Choose a follower or group room on the left to chat in real time.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3">
                {activeContact ? (
                  <button
                    type="button"
                    onClick={() => onOpenProfile(activeContact.id)}
                    className="flex items-center gap-3 text-left group min-w-0"
                  >
                    <Avatar
                      src={activeContact.avatar}
                      firstName={activeContact.first_name}
                      lastName={activeContact.last_name}
                      size="sm"
                      online={onlineUserIds.includes(activeContact.id)}
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-semibold text-neutral-950 group-hover:underline truncate">
                        {activeContact.first_name} {activeContact.last_name}
                      </p>
                      <p className="text-xs text-neutral-500">
                        {onlineUserIds.includes(activeContact.id) ? 'Online now' : 'Offline'} ·{' '}
                        {activeContact.is_public ? 'Public profile' : 'Private profile'}
                      </p>
                    </div>
                  </button>
                ) : activeGroup ? (
                  <div className="min-w-0">
                    <p className="font-display text-sm font-semibold text-neutral-950 truncate">
                      {activeGroup.title}
                    </p>
                    <p className="text-xs text-neutral-500 font-mono tabular-nums">
                      Group room · {activeGroup.members_count} members
                    </p>
                  </div>
                ) : null}
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {loadingThread ? (
                  <div className="h-full flex items-center justify-center text-sm text-neutral-400">
                    Loading conversation...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-neutral-500">
                    No messages yet. Send the first note below.
                  </div>
                ) : (
                  messages.map((m) => {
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
                        <div className={`max-w-[75%] ${mine ? 'text-right' : ''}`}>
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
                <div ref={endRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3.5 border-t border-neutral-200 flex items-center gap-2 bg-neutral-50/50"
              >
                <EmojiPicker onSelect={(em) => setDraft((prev) => `${prev}${em}`)} />
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 h-10 px-3.5 text-sm bg-white border border-neutral-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="h-10 px-4 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium flex items-center gap-1.5 disabled:opacity-40 shrink-0"
                >
                  <Send className="w-4 h-4" />
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

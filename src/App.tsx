import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, MessageSquare, X } from 'lucide-react';
import { AuthView } from './components/AuthView';
import { ChatView } from './components/ChatView';
import { FeedView } from './components/FeedView';
import { GroupsView } from './components/GroupsView';
import { Navbar } from './components/Navbar';
import { PeopleView } from './components/PeopleView';
import { ProfileView } from './components/ProfileView';
import { apiRequest } from './lib/api';
import type { ActiveTab, ChatMessage, NotificationItem, User } from './types';

interface BannerAlert {
  id: string;
  kind: 'notification' | 'message';
  title: string;
  body: string;
  actionUserId?: string;
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<ActiveTab>('feed');
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [chatTargetUserId, setChatTargetUserId] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [incomingPrivateMessage, setIncomingPrivateMessage] = useState<ChatMessage | null>(null);
  const [incomingGroupMessage, setIncomingGroupMessage] = useState<ChatMessage | null>(null);
  const [banner, setBanner] = useState<BannerAlert | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;

  const fetchNotifications = useCallback(async () => {
    try {
      const data = await apiRequest<{ notifications: NotificationItem[] }>('/api/notifications');
      setNotifications(data.notifications);
    } catch {
      // ignore
    }
  }, []);

  const bootstrapSession = useCallback(async () => {
    try {
      const data = await apiRequest<{
        user: User;
        unreadMessages: number;
        onlineUserIds: string[];
      }>('/api/auth/me');
      setCurrentUser(data.user);
      setUnreadMessages(data.unreadMessages);
      setOnlineUserIds(data.onlineUserIds);
      await fetchNotifications();
    } catch {
      setCurrentUser(null);
    } finally {
      setBooting(false);
    }
  }, [fetchNotifications]);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  // Persistent authenticated WebSocket connection with automatic reconnect
  useEffect(() => {
    if (!currentUser) {
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    let closedIntentionally = false;
    let reconnectTimer: number | null = null;

    function connect() {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type: string;
            onlineUserIds?: string[];
            notification?: NotificationItem;
            message?: ChatMessage;
          };

          if (payload.type === 'ws:ready' || payload.type === 'presence:update') {
            if (Array.isArray(payload.onlineUserIds)) {
              setOnlineUserIds(payload.onlineUserIds);
            }
            return;
          }

          if (payload.type === 'notification:new' && payload.notification) {
            const notif = payload.notification;
            setNotifications((prev) =>
              prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev]
            );
            setBanner({
              id: notif.id,
              kind: 'notification',
              title: 'New notification',
              body: `${notif.actor_first_name} ${notif.actor_last_name} ${notif.message}`,
            });
            return;
          }

          if (payload.type === 'private:message' && payload.message) {
            const msg = payload.message;
            setIncomingPrivateMessage(msg);
            if (msg.sender_id !== currentUser?.id) {
              if (activeTabRef.current !== 'messages') {
                setUnreadMessages((c) => c + 1);
                setBanner({
                  id: msg.id,
                  kind: 'message',
                  title: `Message from ${msg.first_name} ${msg.last_name}`,
                  body: msg.content,
                  actionUserId: msg.sender_id,
                });
              }
            }
            return;
          }

          if (payload.type === 'group:message' && payload.message) {
            setIncomingGroupMessage(payload.message);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        if (!closedIntentionally) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    }

    connect();

    return () => {
      closedIntentionally = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [currentUser]);

  // Auto-dismiss transient toast banner
  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => setBanner(null), 6000);
    return () => window.clearTimeout(t);
  }, [banner]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
    }
  }, []);

  const handleSendPrivateMessage = useCallback(
    (recipientId: string, content: string) => {
      sendWs({ type: 'private:message', recipientId, content });
    },
    [sendWs]
  );

  const handleSendGroupMessage = useCallback(
    (groupId: string, content: string) => {
      sendWs({ type: 'group:message', groupId, content });
    },
    [sendWs]
  );

  const handleMarkPeerRead = useCallback(
    (peerId: string) => {
      sendWs({ type: 'private:read', peerId });
      apiRequest<{ unreadMessages: number }>('/api/auth/me')
        .then((res) => setUnreadMessages(res.unreadMessages))
        .catch(() => {});
    },
    [sendWs]
  );

  async function handleRespondNotification(n: NotificationItem, action: 'accept' | 'decline') {
    if (n.type === 'follow_request') {
      await apiRequest(`/api/followers/${n.actor_id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
    } else if (n.type === 'group_invite' && n.entity_id) {
      await apiRequest(`/api/groups/${n.entity_id}/invitation/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
    } else if (n.type === 'group_join_request' && n.entity_id) {
      await apiRequest(`/api/groups/${n.entity_id}/requests/${n.actor_id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
    }
    await fetchNotifications();
  }

  async function handleMarkAllRead() {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
  }

  async function handleLogout() {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    wsRef.current?.close();
    setCurrentUser(null);
    setNotifications([]);
    setUnreadMessages(0);
    setActiveTab('feed');
    setSelectedGroupId(null);
    setProfileUserId(null);
  }

  function openProfile(userId: string) {
    setProfileUserId(userId);
    setActiveTab('profile');
  }

  function openGroup(groupId: string) {
    setSelectedGroupId(groupId);
    setActiveTab('groups');
  }

  function openDirectChat(userId: string) {
    setChatTargetUserId(userId);
    setActiveTab('messages');
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <span className="font-display text-lg font-bold tracking-tight text-neutral-900">
          Commons
        </span>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthView
        onAuthenticated={(user) => {
          setCurrentUser(user);
          void bootstrapSession();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827]">
      <Navbar
        currentUser={currentUser}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'groups') setSelectedGroupId(null);
        }}
        onOpenProfile={openProfile}
        onOpenGroup={openGroup}
        notifications={notifications}
        unreadMessages={unreadMessages}
        onRespondNotification={handleRespondNotification}
        onMarkAllRead={handleMarkAllRead}
        onLogout={handleLogout}
      />

      {activeTab === 'feed' && (
        <FeedView
          currentUser={currentUser}
          onOpenProfile={openProfile}
          onOpenGroup={openGroup}
          onSelectTab={(tab) => setActiveTab(tab)}
        />
      )}

      {activeTab === 'people' && (
        <PeopleView
          currentUser={currentUser}
          onlineUserIds={onlineUserIds}
          onOpenProfile={openProfile}
          onStartChat={openDirectChat}
        />
      )}

      {activeTab === 'groups' && (
        <GroupsView
          currentUser={currentUser}
          selectedGroupId={selectedGroupId}
          onSelectGroup={setSelectedGroupId}
          onOpenProfile={openProfile}
          onSendGroupMessage={handleSendGroupMessage}
          incomingGroupMessage={incomingGroupMessage}
        />
      )}

      {activeTab === 'messages' && (
        <ChatView
          currentUser={currentUser}
          onlineUserIds={onlineUserIds}
          initialTargetUserId={chatTargetUserId}
          onClearInitialTarget={() => setChatTargetUserId(null)}
          onSendPrivateMessage={handleSendPrivateMessage}
          onSendGroupMessage={handleSendGroupMessage}
          onMarkPeerRead={handleMarkPeerRead}
          incomingPrivateMessage={incomingPrivateMessage}
          incomingGroupMessage={incomingGroupMessage}
          onOpenProfile={openProfile}
        />
      )}

      {activeTab === 'profile' && (
        <ProfileView
          userId={profileUserId || currentUser.id}
          currentUser={currentUser}
          onlineUserIds={onlineUserIds}
          onCurrentUserUpdated={setCurrentUser}
          onOpenProfile={openProfile}
          onOpenGroup={openGroup}
          onStartChat={openDirectChat}
        />
      )}

      {/* Distinct live alert toast separating Notifications vs Private Messages */}
      {banner && (
        <div className="fixed bottom-5 right-5 z-50 w-80 bg-white border border-neutral-200 rounded-xl shadow-lg p-4 flex items-start gap-3">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
              banner.kind === 'message'
                ? 'bg-blue-50 text-[#1D4ED8]'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            {banner.kind === 'message' ? (
              <MessageSquare className="w-4 h-4" />
            ) : (
              <Bell className="w-4 h-4" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-neutral-900">{banner.title}</p>
            <p className="text-xs text-neutral-600 mt-0.5 line-clamp-2">{banner.body}</p>
            {banner.kind === 'message' && banner.actionUserId && (
              <button
                type="button"
                onClick={() => {
                  const target = banner.actionUserId!;
                  setBanner(null);
                  openDirectChat(target);
                }}
                className="mt-1.5 text-xs font-medium text-[#1D4ED8] hover:underline"
              >
                Reply in Messages
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss"
            className="text-neutral-400 hover:text-neutral-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

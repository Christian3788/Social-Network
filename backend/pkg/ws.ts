import type { IncomingMessage, Server as HttpServer } from 'http';
import { v4 as uuidv4 } from 'uuid';
import { WebSocket, WebSocketServer } from 'ws';
import { getUserFromSessionToken, parseCookieHeader, SESSION_COOKIE_NAME } from './auth.ts';
import { getDb } from './db/sqlite/sqlite.ts';

interface AuthedSocket extends WebSocket {
  userId?: string;
}

const connections = new Map<string, Set<AuthedSocket>>();

export function getOnlineUserIds(): string[] {
  return Array.from(connections.keys());
}

export function sendToUser(userId: string, payload: Record<string, unknown>): void {
  const sockets = connections.get(userId);
  if (!sockets) return;
  const serialized = JSON.stringify(payload);
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

export function sendToUsers(userIds: string[], payload: Record<string, unknown>): void {
  const serialized = JSON.stringify(payload);
  for (const uid of userIds) {
    const sockets = connections.get(uid);
    if (!sockets) continue;
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(serialized);
      }
    }
  }
}

function broadcastPresence(): void {
  const payload = JSON.stringify({
    type: 'presence:update',
    onlineUserIds: getOnlineUserIds(),
  });
  for (const sockets of connections.values()) {
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        sock.send(payload);
      }
    }
  }
}

export function attachWebSocketServer(server: HttpServer): WebSocketServer {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: AuthedSocket, req: IncomingMessage) => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const user = getUserFromSessionToken(cookies[SESSION_COOKIE_NAME]);

    if (!user) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    ws.userId = user.id;
    let userSet = connections.get(user.id);
    if (!userSet) {
      userSet = new Set();
      connections.set(user.id, userSet);
    }
    userSet.add(ws);

    ws.send(
      JSON.stringify({
        type: 'ws:ready',
        userId: user.id,
        onlineUserIds: getOnlineUserIds(),
      })
    );
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          recipientId?: string;
          groupId?: string;
          peerId?: string;
          content?: string;
        };

        const db = getDb();

        if (msg.type === 'private:message') {
          const recipientId = String(msg.recipientId || '').trim();
          const content = String(msg.content || '').trim();
          if (!recipientId || !content || content.length > 2000 || recipientId === user.id) {
            return;
          }

          // Eligibility: at least one of the users must be following the other
          const followRel = db
            .prepare(
              `SELECT follower_id, following_id FROM followers
               WHERE status = 'accepted'
               AND ((follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?))`
            )
            .all(user.id, recipientId, recipientId, user.id) as Array<{
            follower_id: string;
            following_id: string;
          }>;

          if (followRel.length === 0) {
            ws.send(
              JSON.stringify({
                type: 'chat:error',
                message: 'You can only message users when at least one of you follows the other.',
              })
            );
            return;
          }

          const recipient = db
            .prepare('SELECT id, is_public FROM users WHERE id = ?')
            .get(recipientId) as { id: string; is_public: number } | undefined;
          if (!recipient) return;

          const id = uuidv4();
          db.prepare(
            `INSERT INTO private_messages (id, sender_id, recipient_id, content) VALUES (?, ?, ?, ?)`
          ).run(id, user.id, recipientId, content);

          const saved = db
            .prepare(
              `SELECT m.id, m.sender_id, m.recipient_id, m.content, m.is_read, m.created_at,
                      u.first_name, u.last_name, u.avatar, u.nickname
               FROM private_messages m
               JOIN users u ON u.id = m.sender_id
               WHERE m.id = ?`
            )
            .get(id) as Record<string, unknown>;

          // Always confirm to sender
          sendToUser(user.id, { type: 'private:message', message: saved });

          // Recipient instantly receives through WebSocket if they follow the sender OR have a public profile
          const recipientFollowsSender = followRel.some(
            (r) => r.follower_id === recipientId && r.following_id === user.id
          );
          if (recipientFollowsSender || recipient.is_public === 1) {
            sendToUser(recipientId, { type: 'private:message', message: saved });
          }
          return;
        }

        if (msg.type === 'private:read') {
          const peerId = String(msg.peerId || '').trim();
          if (!peerId) return;
          db.prepare(
            `UPDATE private_messages SET is_read = 1 WHERE sender_id = ? AND recipient_id = ? AND is_read = 0`
          ).run(peerId, user.id);
          return;
        }

        if (msg.type === 'group:message') {
          const groupId = String(msg.groupId || '').trim();
          const content = String(msg.content || '').trim();
          if (!groupId || !content || content.length > 2000) return;

          const membership = db
            .prepare(
              `SELECT id FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`
            )
            .get(groupId, user.id);
          if (!membership) {
            ws.send(
              JSON.stringify({
                type: 'chat:error',
                message: 'Only accepted group members can post in this group chat.',
              })
            );
            return;
          }

          const id = uuidv4();
          db.prepare(
            `INSERT INTO group_messages (id, group_id, sender_id, content) VALUES (?, ?, ?, ?)`
          ).run(id, groupId, user.id, content);

          const saved = db
            .prepare(
              `SELECT gm.id, gm.group_id, gm.sender_id, gm.content, gm.created_at,
                      u.first_name, u.last_name, u.avatar, u.nickname
               FROM group_messages gm
               JOIN users u ON u.id = gm.sender_id
               WHERE gm.id = ?`
            )
            .get(id) as Record<string, unknown>;

          const members = db
            .prepare(`SELECT user_id FROM group_members WHERE group_id = ? AND status = 'accepted'`)
            .all(groupId) as Array<{ user_id: string }>;

          sendToUsers(
            members.map((m) => m.user_id),
            { type: 'group:message', message: saved }
          );
        }
      } catch {
        // Ignore malformed payloads
      }
    });

    ws.on('close', () => {
      const set = connections.get(user.id);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          connections.delete(user.id);
        }
      }
      broadcastPresence();
    });
  });

  return wss;
}

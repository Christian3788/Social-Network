import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  requireAuth,
  setSessionCookie,
  type AuthenticatedRequest,
} from './auth.ts';
import { getDb } from './db/sqlite/sqlite.ts';
import { persistUploadedImage, uploadMiddleware } from './uploads.ts';
import { getOnlineUserIds, sendToUser } from './ws.ts';

export const apiRouter = Router();

function createNotification(params: {
  userId: string;
  actorId: string;
  type:
    | 'follow_request'
    | 'follow_accepted'
    | 'new_follower'
    | 'group_invite'
    | 'group_join_request'
    | 'group_event'
    | 'post_comment';
  entityId: string | null;
  message: string;
  status?: 'pending' | 'accepted' | 'declined' | 'info';
}) {
  if (params.userId === params.actorId) return;
  const db = getDb();
  const id = uuidv4();
  const status = params.status ?? 'info';

  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, entity_id, message, is_read, status)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(id, params.userId, params.actorId, params.type, params.entityId, params.message, status);

  const enriched = db
    .prepare(
      `SELECT n.*, u.first_name as actor_first_name, u.last_name as actor_last_name, u.avatar as actor_avatar, u.nickname as actor_nickname
       FROM notifications n
       JOIN users u ON u.id = n.actor_id
       WHERE n.id = ?`
    )
    .get(id) as Record<string, unknown>;

  sendToUser(params.userId, { type: 'notification:new', notification: enriched });
}

function hydratePosts(
  posts: Array<Record<string, unknown>>,
  viewerId: string
): Array<Record<string, unknown>> {
  const db = getDb();
  if (posts.length === 0) return [];

  const commentsStmt = db.prepare(
    `SELECT c.id, c.post_id, c.user_id, c.content, c.image, c.created_at,
            u.first_name, u.last_name, u.avatar, u.nickname
     FROM comments c
     JOIN users u ON u.id = c.user_id
     WHERE c.post_id = ?
     ORDER BY c.created_at ASC`
  );

  const likeCountStmt = db.prepare(`SELECT COUNT(*) as count FROM post_likes WHERE post_id = ?`);
  const viewerLikedStmt = db.prepare(
    `SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?`
  );

  return posts.map((p) => {
    const postId = String(p.id);
    const comments = commentsStmt.all(postId);
    const likes = (likeCountStmt.get(postId) as { count: number }).count;
    const liked = Boolean(viewerLikedStmt.get(postId, viewerId));
    return {
      ...p,
      likes_count: likes,
      liked_by_me: liked,
      comments,
      comments_count: comments.length,
    };
  });
}

function canViewPost(postId: string, viewerId: string): { allowed: boolean; post?: Record<string, unknown> } {
  const db = getDb();
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(postId) as
    | { id: string; user_id: string; group_id: string | null; privacy: string }
    | undefined;
  if (!post) return { allowed: false };

  if (post.group_id) {
    const mem = db
      .prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`)
      .get(post.group_id, viewerId);
    return { allowed: Boolean(mem), post };
  }

  if (post.user_id === viewerId || post.privacy === 'public') {
    return { allowed: true, post };
  }

  if (post.privacy === 'almost_private') {
    const isFollower = db
      .prepare(`SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ? AND status = 'accepted'`)
      .get(viewerId, post.user_id);
    return { allowed: Boolean(isFollower), post };
  }

  if (post.privacy === 'private') {
    const allowedViewer = db
      .prepare(`SELECT 1 FROM post_allowed_viewers WHERE post_id = ? AND user_id = ?`)
      .get(post.id, viewerId);
    return { allowed: Boolean(allowedViewer), post };
  }

  return { allowed: false };
}

// ---------- AUTH ----------

apiRouter.post('/auth/register', uploadMiddleware.single('avatar'), (req, res: Response) => {
  try {
    const db = getDb();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const first_name = String(req.body.first_name || '').trim();
    const last_name = String(req.body.last_name || '').trim();
    const date_of_birth = String(req.body.date_of_birth || '').trim();
    const nickname = String(req.body.nickname || '').trim().slice(0, 40);
    const about_me = String(req.body.about_me || '').trim().slice(0, 500);

    if (!email || !email.includes('@') || !password || !first_name || !last_name || !date_of_birth) {
      res.status(400).json({
        error: 'Email, password, first name, last name, and date of birth are required.',
      });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const avatarPath = persistUploadedImage(req.file);
    const id = uuidv4();
    const passwordHash = bcrypt.hashSync(password, 10);

    db.prepare(
      `INSERT INTO users (id, email, password_hash, first_name, last_name, date_of_birth, avatar, nickname, about_me, is_public)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(id, email, passwordHash, first_name, last_name, date_of_birth, avatarPath, nickname, about_me);

    const sessionId = createSession(id);
    setSessionCookie(res, sessionId);

    const user = db
      .prepare(
        `SELECT id, email, first_name, last_name, date_of_birth, avatar, nickname, about_me, is_public, created_at
         FROM users WHERE id = ?`
      )
      .get(id);

    res.status(201).json({ user });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed' });
  }
});

apiRouter.post('/auth/login', (req, res: Response) => {
  const db = getDb();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT id, email, password_hash, first_name, last_name, date_of_birth, avatar, nickname, about_me, is_public, created_at
       FROM users WHERE email = ?`
    )
    .get(email) as (Record<string, unknown> & { id: string; password_hash: string }) | undefined;

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const sessionId = createSession(row.id);
  setSessionCookie(res, sessionId);

  const { password_hash: _removed, ...safeUser } = row;
  res.json({ user: safeUser });
});

apiRouter.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  if (req.sessionId) {
    deleteSession(req.sessionId);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const unreadNotifications = (
    db.prepare('SELECT COUNT(*) as count FROM notifications WHERE user_id = ? AND is_read = 0').get(uid) as {
      count: number;
    }
  ).count;
  const unreadMessages = (
    db.prepare('SELECT COUNT(*) as count FROM private_messages WHERE recipient_id = ? AND is_read = 0').get(uid) as {
      count: number;
    }
  ).count;

  res.json({
    user: req.user,
    unreadNotifications,
    unreadMessages,
    onlineUserIds: getOnlineUserIds(),
  });
});

// ---------- USERS, PROFILES & FOLLOWERS ----------

apiRouter.get('/users', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user!.id;
  const q = String(req.query.q || '').trim().toLowerCase();

  const users = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname, u.about_me, u.is_public, u.created_at,
              (SELECT status FROM followers WHERE follower_id = ? AND following_id = u.id) as follow_status,
              (SELECT status FROM followers WHERE follower_id = u.id AND following_id = ?) as followed_by_status,
              (SELECT COUNT(*) FROM followers WHERE following_id = u.id AND status = 'accepted') as followers_count,
              (SELECT COUNT(*) FROM followers WHERE follower_id = u.id AND status = 'accepted') as following_count
       FROM users u
       ORDER BY u.first_name ASC, u.last_name ASC`
    )
    .all(viewerId, viewerId) as Array<Record<string, unknown>>;

  const filtered = q
    ? users.filter((u) => {
        const hay = `${u.first_name} ${u.last_name} ${u.nickname} ${u.about_me}`.toLowerCase();
        return hay.includes(q);
      })
    : users;

  res.json({ users: filtered });
});

apiRouter.get('/users/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user!.id;
  const targetId = String(req.params.id);

  const user = db
    .prepare(
      `SELECT id, email, first_name, last_name, date_of_birth, avatar, nickname, about_me, is_public, created_at
       FROM users WHERE id = ?`
    )
    .get(targetId) as Record<string, unknown> | undefined;

  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  const followRow = db
    .prepare(`SELECT status FROM followers WHERE follower_id = ? AND following_id = ?`)
    .get(viewerId, targetId) as { status: string } | undefined;

  const followedByRow = db
    .prepare(`SELECT status FROM followers WHERE follower_id = ? AND following_id = ?`)
    .get(targetId, viewerId) as { status: string } | undefined;

  const isOwner = viewerId === targetId;
  const isFollower = followRow?.status === 'accepted';
  const canViewDetails = isOwner || user.is_public === 1 || isFollower;

  const followersCount = (
    db
      .prepare(`SELECT COUNT(*) as count FROM followers WHERE following_id = ? AND status = 'accepted'`)
      .get(targetId) as { count: number }
  ).count;

  const followingCount = (
    db
      .prepare(`SELECT COUNT(*) as count FROM followers WHERE follower_id = ? AND status = 'accepted'`)
      .get(targetId) as { count: number }
  ).count;

  if (!canViewDetails) {
    res.json({
      profile: {
        id: user.id,
        first_name: user.first_name,
        last_name: user.last_name,
        avatar: user.avatar,
        nickname: user.nickname,
        is_public: user.is_public,
      },
      can_view_details: false,
      is_owner: false,
      follow_status: followRow?.status || null,
      followed_by_status: followedByRow?.status || null,
      followers_count: followersCount,
      following_count: followingCount,
      followers: [],
      following: [],
      posts: [],
      activity: [],
    });
    return;
  }

  const followers = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname, u.is_public
       FROM followers f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = ? AND f.status = 'accepted'
       ORDER BY f.created_at DESC`
    )
    .all(targetId);

  const following = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname, u.is_public
       FROM followers f
       JOIN users u ON u.id = f.following_id
       WHERE f.follower_id = ? AND f.status = 'accepted'
       ORDER BY f.created_at DESC`
    )
    .all(targetId);

  const rawPosts = db
    .prepare(
      `SELECT p.*, u.first_name, u.last_name, u.avatar, u.nickname
       FROM posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.user_id = ? AND p.group_id IS NULL
         AND (
           p.user_id = ?
           OR p.privacy = 'public'
           OR (p.privacy = 'almost_private' AND EXISTS (
             SELECT 1 FROM followers f WHERE f.follower_id = ? AND f.following_id = p.user_id AND f.status = 'accepted'
           ))
           OR (p.privacy = 'private' AND EXISTS (
             SELECT 1 FROM post_allowed_viewers pav WHERE pav.post_id = p.id AND pav.user_id = ?
           ))
         )
       ORDER BY p.created_at DESC`
    )
    .all(targetId, viewerId, viewerId, viewerId) as Array<Record<string, unknown>>;

  const posts = hydratePosts(rawPosts, viewerId);

  // User activity summary (recent posts, comments on visible posts, joined groups, RSVPs)
  const recentComments = db
    .prepare(
      `SELECT c.id, c.created_at, 'comment' as activity_type,
              'Commented on a post: "' || substr(c.content, 1, 70) || '"' as summary
       FROM comments c
       JOIN posts p ON p.id = c.post_id
       WHERE c.user_id = ? AND p.group_id IS NULL AND (p.privacy = 'public' OR p.user_id = ? OR ? = ?)
       ORDER BY c.created_at DESC LIMIT 6`
    )
    .all(targetId, viewerId, viewerId, targetId) as Array<Record<string, unknown>>;

  const recentGroups = db
    .prepare(
      `SELECT gm.id, gm.created_at, 'group' as activity_type,
              'Joined group ' || g.title as summary, g.id as group_id
       FROM group_members gm
       JOIN groups g ON g.id = gm.group_id
       WHERE gm.user_id = ? AND gm.status = 'accepted'
       ORDER BY gm.created_at DESC LIMIT 6`
    )
    .all(targetId) as Array<Record<string, unknown>>;

  const recentPostActivity = posts.slice(0, 6).map((p) => ({
    id: `act-post-${p.id}`,
    created_at: p.created_at,
    activity_type: 'post',
    summary: `Published a ${String(p.privacy).replace('_', ' ')} post`,
  }));

  const activity = [...recentPostActivity, ...recentComments, ...recentGroups]
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 12);

  res.json({
    profile: user,
    can_view_details: true,
    is_owner: isOwner,
    follow_status: followRow?.status || null,
    followed_by_status: followedByRow?.status || null,
    followers_count: followersCount,
    following_count: followingCount,
    followers,
    following,
    posts,
    activity,
  });
});

apiRouter.patch('/users/me', requireAuth, uploadMiddleware.single('avatar'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const db = getDb();
    const uid = req.user!.id;

    const updates: string[] = [];
    const values: unknown[] = [];

    if (req.body.is_public !== undefined) {
      const isPub = req.body.is_public === true || req.body.is_public === 'true' || req.body.is_public === 1 || req.body.is_public === '1' ? 1 : 0;
      updates.push('is_public = ?');
      values.push(isPub);
    }

    if (req.body.nickname !== undefined) {
      updates.push('nickname = ?');
      values.push(String(req.body.nickname).trim().slice(0, 40));
    }

    if (req.body.about_me !== undefined) {
      updates.push('about_me = ?');
      values.push(String(req.body.about_me).trim().slice(0, 500));
    }

    if (req.file) {
      const avatarPath = persistUploadedImage(req.file);
      updates.push('avatar = ?');
      values.push(avatarPath);
    }

    if (updates.length > 0) {
      values.push(uid);
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    }

    const updated = db
      .prepare(
        `SELECT id, email, first_name, last_name, date_of_birth, avatar, nickname, about_me, is_public, created_at
         FROM users WHERE id = ?`
      )
      .get(uid);

    res.json({ user: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Update failed' });
  }
});

apiRouter.post('/users/:id/follow', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user!.id;
  const targetId = String(req.params.id);

  if (viewerId === targetId) {
    res.status(400).json({ error: 'You cannot follow yourself.' });
    return;
  }

  const target = db
    .prepare('SELECT id, is_public FROM users WHERE id = ?')
    .get(targetId) as { id: string; is_public: number } | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const existing = db
    .prepare('SELECT id, status FROM followers WHERE follower_id = ? AND following_id = ?')
    .get(viewerId, targetId) as { id: string; status: string } | undefined;

  if (existing) {
    res.json({ status: existing.status });
    return;
  }

  const status = target.is_public === 1 ? 'accepted' : 'pending';
  const id = uuidv4();
  db.prepare(
    `INSERT INTO followers (id, follower_id, following_id, status) VALUES (?, ?, ?, ?)`
  ).run(id, viewerId, targetId, status);

  if (status === 'pending') {
    createNotification({
      userId: targetId,
      actorId: viewerId,
      type: 'follow_request',
      entityId: id,
      message: 'requested to follow you',
      status: 'pending',
    });
  } else {
    createNotification({
      userId: targetId,
      actorId: viewerId,
      type: 'new_follower',
      entityId: viewerId,
      message: 'started following you',
      status: 'info',
    });
  }

  res.status(201).json({ status });
});

apiRouter.delete('/users/:id/follow', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user!.id;
  const targetId = String(req.params.id);

  db.prepare('DELETE FROM followers WHERE follower_id = ? AND following_id = ?').run(
    viewerId,
    targetId
  );
  res.json({ status: null });
});

apiRouter.post('/followers/:followerId/respond', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const targetId = req.user!.id;
  const followerId = String(req.params.followerId);
  const action = String(req.body.action || '');

  if (action !== 'accept' && action !== 'decline') {
    res.status(400).json({ error: 'Invalid action. Use accept or decline.' });
    return;
  }

  const row = db
    .prepare(`SELECT id FROM followers WHERE follower_id = ? AND following_id = ? AND status = 'pending'`)
    .get(followerId, targetId) as { id: string } | undefined;

  if (!row) {
    res.status(404).json({ error: 'Follow request not found.' });
    return;
  }

  if (action === 'accept') {
    db.prepare(`UPDATE followers SET status = 'accepted' WHERE id = ?`).run(row.id);
    db.prepare(
      `UPDATE notifications SET status = 'accepted', is_read = 1
       WHERE user_id = ? AND actor_id = ? AND type = 'follow_request'`
    ).run(targetId, followerId);

    createNotification({
      userId: followerId,
      actorId: targetId,
      type: 'follow_accepted',
      entityId: targetId,
      message: 'accepted your follow request',
      status: 'info',
    });
  } else {
    db.prepare(`DELETE FROM followers WHERE id = ?`).run(row.id);
    db.prepare(
      `UPDATE notifications SET status = 'declined', is_read = 1
       WHERE user_id = ? AND actor_id = ? AND type = 'follow_request'`
    ).run(targetId, followerId);
  }

  res.json({ ok: true, action });
});

apiRouter.get('/followers/my-followers', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const followers = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname
       FROM followers f
       JOIN users u ON u.id = f.follower_id
       WHERE f.following_id = ? AND f.status = 'accepted'
       ORDER BY u.first_name ASC`
    )
    .all(uid);
  res.json({ followers });
});

// ---------- POSTS & COMMENTS ----------

apiRouter.get('/posts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const viewerId = req.user!.id;
  const filter = String(req.query.filter || 'all');

  const sql = `
    SELECT p.*, u.first_name, u.last_name, u.avatar, u.nickname
    FROM posts p
    JOIN users u ON u.id = p.user_id
    WHERE p.group_id IS NULL
      AND (
        p.user_id = ?
        OR p.privacy = 'public'
        OR (p.privacy = 'almost_private' AND EXISTS (
          SELECT 1 FROM followers f WHERE f.follower_id = ? AND f.following_id = p.user_id AND f.status = 'accepted'
        ))
        OR (p.privacy = 'private' AND EXISTS (
          SELECT 1 FROM post_allowed_viewers pav WHERE pav.post_id = p.id AND pav.user_id = ?
        ))
      )
      ${filter === 'following' ? `AND (p.user_id = ? OR EXISTS (SELECT 1 FROM followers f2 WHERE f2.follower_id = ? AND f2.following_id = p.user_id AND f2.status = 'accepted'))` : ''}
    ORDER BY p.created_at DESC
    LIMIT 60
  `;

  const params =
    filter === 'following'
      ? [viewerId, viewerId, viewerId, viewerId, viewerId]
      : [viewerId, viewerId, viewerId];

  const rawPosts = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  res.json({ posts: hydratePosts(rawPosts, viewerId) });
});

apiRouter.post('/posts', requireAuth, uploadMiddleware.single('image'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const db = getDb();
    const uid = req.user!.id;
    const content = String(req.body.content || '').trim();
    const groupId = req.body.group_id ? String(req.body.group_id).trim() : null;
    const privacyRaw = String(req.body.privacy || 'public');
    const privacy = ['public', 'almost_private', 'private'].includes(privacyRaw)
      ? privacyRaw
      : 'public';

    if (!content && !req.file) {
      res.status(400).json({ error: 'Post must contain text or an image.' });
      return;
    }

    if (groupId) {
      const mem = db
        .prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`)
        .get(groupId, uid);
      if (!mem) {
        res.status(403).json({ error: 'Only accepted group members can post in this group.' });
        return;
      }
    }

    const imagePath = persistUploadedImage(req.file);
    const id = uuidv4();

    let allowedIds: string[] = [];
    if (!groupId && privacy === 'private' && req.body.allowed_viewer_ids) {
      try {
        const parsed = JSON.parse(String(req.body.allowed_viewer_ids));
        if (Array.isArray(parsed)) {
          allowedIds = parsed.map(String);
        }
      } catch {
        allowedIds = [];
      }
    }

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO posts (id, user_id, group_id, content, image, privacy) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, uid, groupId, content, imagePath, groupId ? 'public' : privacy);

      if (!groupId && privacy === 'private' && allowedIds.length > 0) {
        const checkFollower = db.prepare(
          `SELECT 1 FROM followers WHERE follower_id = ? AND following_id = ? AND status = 'accepted'`
        );
        const insertViewer = db.prepare(
          `INSERT OR IGNORE INTO post_allowed_viewers (post_id, user_id) VALUES (?, ?)`
        );
        for (const fid of allowedIds) {
          if (checkFollower.get(fid, uid)) {
            insertViewer.run(id, fid);
          }
        }
      }
    });
    tx();

    const row = db
      .prepare(
        `SELECT p.*, u.first_name, u.last_name, u.avatar, u.nickname
         FROM posts p
         JOIN users u ON u.id = p.user_id
         WHERE p.id = ?`
      )
      .get(id) as Record<string, unknown>;

    res.status(201).json({ post: hydratePosts([row], uid)[0] });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create post' });
  }
});

apiRouter.post('/posts/:id/like', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const postId = String(req.params.id);

  const access = canViewPost(postId, uid);
  if (!access.allowed) {
    res.status(403).json({ error: 'Not allowed to interact with this post.' });
    return;
  }

  const existing = db
    .prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?')
    .get(postId, uid);

  if (existing) {
    db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, uid);
  } else {
    db.prepare('INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)').run(postId, uid);
  }

  const count = (
    db.prepare('SELECT COUNT(*) as count FROM post_likes WHERE post_id = ?').get(postId) as {
      count: number;
    }
  ).count;

  res.json({ liked_by_me: !existing, likes_count: count });
});

apiRouter.post('/posts/:id/comments', requireAuth, uploadMiddleware.single('image'), (req: AuthenticatedRequest, res: Response) => {
  try {
    const db = getDb();
    const uid = req.user!.id;
    const postId = String(req.params.id);
    const content = String(req.body.content || '').trim();

    if (!content && !req.file) {
      res.status(400).json({ error: 'Comment must include text or an image.' });
      return;
    }

    const access = canViewPost(postId, uid);
    if (!access.allowed || !access.post) {
      res.status(403).json({ error: 'Not allowed to comment on this post.' });
      return;
    }

    const imagePath = persistUploadedImage(req.file);
    const id = uuidv4();

    db.prepare(
      `INSERT INTO comments (id, post_id, user_id, content, image) VALUES (?, ?, ?, ?, ?)`
    ).run(id, postId, uid, content, imagePath);

    const postAuthorId = String(access.post.user_id);
    if (postAuthorId !== uid) {
      createNotification({
        userId: postAuthorId,
        actorId: uid,
        type: 'post_comment',
        entityId: postId,
        message: 'commented on your post',
        status: 'info',
      });
    }

    const comment = db
      .prepare(
        `SELECT c.id, c.post_id, c.user_id, c.content, c.image, c.created_at,
                u.first_name, u.last_name, u.avatar, u.nickname
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.id = ?`
      )
      .get(id);

    res.status(201).json({ comment });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to comment' });
  }
});

// ---------- GROUPS & EVENTS ----------

apiRouter.get('/groups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;

  const groups = db
    .prepare(
      `SELECT g.*,
              u.first_name as creator_first_name, u.last_name as creator_last_name,
              (SELECT COUNT(*) FROM group_members WHERE group_id = g.id AND status = 'accepted') as members_count,
              (SELECT COUNT(*) FROM group_events WHERE group_id = g.id) as events_count,
              (SELECT status FROM group_members WHERE group_id = g.id AND user_id = ?) as membership_status,
              (SELECT role FROM group_members WHERE group_id = g.id AND user_id = ?) as membership_role
       FROM groups g
       JOIN users u ON u.id = g.creator_id
       ORDER BY g.created_at DESC`
    )
    .all(uid, uid);

  res.json({ groups });
});

apiRouter.post('/groups', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();

  if (!title || !description) {
    res.status(400).json({ error: 'Group title and description are required.' });
    return;
  }

  const groupId = uuidv4();
  const memberId = uuidv4();

  const tx = db.transaction(() => {
    db.prepare(`INSERT INTO groups (id, creator_id, title, description) VALUES (?, ?, ?, ?)`).run(
      groupId,
      uid,
      title.slice(0, 100),
      description.slice(0, 600)
    );
    db.prepare(
      `INSERT INTO group_members (id, group_id, user_id, role, status) VALUES (?, ?, ?, 'creator', 'accepted')`
    ).run(memberId, groupId, uid);
  });
  tx();

  const group = db
    .prepare(
      `SELECT g.*, u.first_name as creator_first_name, u.last_name as creator_last_name,
              1 as members_count, 0 as events_count, 'accepted' as membership_status, 'creator' as membership_role
       FROM groups g
       JOIN users u ON u.id = g.creator_id
       WHERE g.id = ?`
    )
    .get(groupId);

  res.status(201).json({ group });
});

apiRouter.get('/groups/:id', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.id);

  const group = db
    .prepare(
      `SELECT g.*,
              u.first_name as creator_first_name, u.last_name as creator_last_name, u.avatar as creator_avatar,
              (SELECT COUNT(*) FROM group_members WHERE group_id = g.id AND status = 'accepted') as members_count,
              (SELECT status FROM group_members WHERE group_id = g.id AND user_id = ?) as membership_status,
              (SELECT role FROM group_members WHERE group_id = g.id AND user_id = ?) as membership_role
       FROM groups g
       JOIN users u ON u.id = g.creator_id
       WHERE g.id = ?`
    )
    .get(uid, uid, groupId) as Record<string, unknown> | undefined;

  if (!group) {
    res.status(404).json({ error: 'Group not found' });
    return;
  }

  const isMember = group.membership_status === 'accepted';
  const isCreator = group.creator_id === uid;

  if (!isMember) {
    res.json({
      group,
      is_member: false,
      members: [],
      pending_requests: [],
      invitable_users: [],
      posts: [],
      events: [],
      messages: [],
    });
    return;
  }

  const members = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname, gm.role, gm.created_at as joined_at
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = ? AND gm.status = 'accepted'
       ORDER BY gm.role DESC, u.first_name ASC`
    )
    .all(groupId);

  const pendingRequests = isCreator
    ? db
        .prepare(
          `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname, gm.created_at
           FROM group_members gm
           JOIN users u ON u.id = gm.user_id
           WHERE gm.group_id = ? AND gm.status = 'requested'
           ORDER BY gm.created_at DESC`
        )
        .all(groupId)
    : [];

  const invitableUsers = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname
       FROM users u
       WHERE NOT EXISTS (
         SELECT 1 FROM group_members gm WHERE gm.group_id = ? AND gm.user_id = u.id
       )
       ORDER BY u.first_name ASC`
    )
    .all(groupId);

  const rawPosts = db
    .prepare(
      `SELECT p.*, u.first_name, u.last_name, u.avatar, u.nickname
       FROM posts p
       JOIN users u ON u.id = p.user_id
       WHERE p.group_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(groupId) as Array<Record<string, unknown>>;

  const posts = hydratePosts(rawPosts, uid);

  const rawEvents = db
    .prepare(
      `SELECT e.*, u.first_name as creator_first_name, u.last_name as creator_last_name
       FROM group_events e
       JOIN users u ON u.id = e.creator_id
       WHERE e.group_id = ?
       ORDER BY e.event_time ASC`
    )
    .all(groupId) as Array<Record<string, unknown>>;

  const rsvpStmt = db.prepare(
    `SELECT er.response, u.id, u.first_name, u.last_name, u.avatar
     FROM event_responses er
     JOIN users u ON u.id = er.user_id
     WHERE er.event_id = ?`
  );

  const events = rawEvents.map((ev) => {
    const responses = rsvpStmt.all(String(ev.id)) as Array<{
      response: string;
      id: string;
      first_name: string;
      last_name: string;
      avatar: string;
    }>;
    const going = responses.filter((r) => r.response === 'going');
    const notGoing = responses.filter((r) => r.response === 'not_going');
    const myResp = responses.find((r) => r.id === uid)?.response || null;
    return {
      ...ev,
      going,
      not_going: notGoing,
      my_response: myResp,
    };
  });

  const messages = db
    .prepare(
      `SELECT gm.id, gm.group_id, gm.sender_id, gm.content, gm.created_at,
              u.first_name, u.last_name, u.avatar, u.nickname
       FROM group_messages gm
       JOIN users u ON u.id = gm.sender_id
       WHERE gm.group_id = ?
       ORDER BY gm.created_at ASC
       LIMIT 100`
    )
    .all(groupId);

  res.json({
    group,
    is_member: true,
    members,
    pending_requests: pendingRequests,
    invitable_users: invitableUsers,
    posts,
    events,
    messages,
  });
});

apiRouter.post('/groups/:id/request', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.id);

  const group = db
    .prepare('SELECT id, creator_id, title FROM groups WHERE id = ?')
    .get(groupId) as { id: string; creator_id: string; title: string } | undefined;
  if (!group) {
    res.status(404).json({ error: 'Group not found' });
    return;
  }

  const existing = db
    .prepare('SELECT status FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, uid) as { status: string } | undefined;

  if (existing) {
    res.json({ status: existing.status });
    return;
  }

  db.prepare(
    `INSERT INTO group_members (id, group_id, user_id, role, status) VALUES (?, ?, ?, 'member', 'requested')`
  ).run(uuidv4(), groupId, uid);

  createNotification({
    userId: group.creator_id,
    actorId: uid,
    type: 'group_join_request',
    entityId: groupId,
    message: `requested to join ${group.title}`,
    status: 'pending',
  });

  res.status(201).json({ status: 'requested' });
});

apiRouter.post('/groups/:id/invite', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.id);
  const targetUserId = String(req.body.user_id || '').trim();

  const group = db
    .prepare('SELECT id, title FROM groups WHERE id = ?')
    .get(groupId) as { id: string; title: string } | undefined;
  if (!group) {
    res.status(404).json({ error: 'Group not found' });
    return;
  }

  const inviterMem = db
    .prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`)
    .get(groupId, uid);
  if (!inviterMem) {
    res.status(403).json({ error: 'Only accepted members can invite users.' });
    return;
  }

  const existing = db
    .prepare('SELECT status FROM group_members WHERE group_id = ? AND user_id = ?')
    .get(groupId, targetUserId);
  if (existing) {
    res.status(409).json({ error: 'User already has a membership or pending request/invite.' });
    return;
  }

  db.prepare(
    `INSERT INTO group_members (id, group_id, user_id, role, status, invited_by) VALUES (?, ?, ?, 'member', 'invited', ?)`
  ).run(uuidv4(), groupId, targetUserId, uid);

  createNotification({
    userId: targetUserId,
    actorId: uid,
    type: 'group_invite',
    entityId: groupId,
    message: `invited you to join ${group.title}`,
    status: 'pending',
  });

  res.status(201).json({ ok: true });
});

apiRouter.post('/groups/:id/invitation/respond', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.id);
  const action = String(req.body.action || '');

  if (action !== 'accept' && action !== 'decline') {
    res.status(400).json({ error: 'Invalid action.' });
    return;
  }

  const invite = db
    .prepare(`SELECT id FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'invited'`)
    .get(groupId, uid) as { id: string } | undefined;

  if (!invite) {
    res.status(404).json({ error: 'Group invitation not found.' });
    return;
  }

  if (action === 'accept') {
    db.prepare(`UPDATE group_members SET status = 'accepted' WHERE id = ?`).run(invite.id);
    db.prepare(
      `UPDATE notifications SET status = 'accepted', is_read = 1
       WHERE user_id = ? AND entity_id = ? AND type = 'group_invite'`
    ).run(uid, groupId);
  } else {
    db.prepare(`DELETE FROM group_members WHERE id = ?`).run(invite.id);
    db.prepare(
      `UPDATE notifications SET status = 'declined', is_read = 1
       WHERE user_id = ? AND entity_id = ? AND type = 'group_invite'`
    ).run(uid, groupId);
  }

  res.json({ ok: true, action });
});

apiRouter.post('/groups/:id/requests/:userId/respond', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.id);
  const requesterId = String(req.params.userId);
  const action = String(req.body.action || '');

  if (action !== 'accept' && action !== 'decline') {
    res.status(400).json({ error: 'Invalid action.' });
    return;
  }

  const group = db
    .prepare('SELECT id, creator_id FROM groups WHERE id = ?')
    .get(groupId) as { id: string; creator_id: string } | undefined;
  if (!group) {
    res.status(404).json({ error: 'Group not found.' });
    return;
  }

  if (group.creator_id !== uid) {
    res.status(403).json({ error: 'Only the group creator can accept or decline join requests.' });
    return;
  }

  const joinReq = db
    .prepare(`SELECT id FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'requested'`)
    .get(groupId, requesterId) as { id: string } | undefined;

  if (!joinReq) {
    res.status(404).json({ error: 'Join request not found.' });
    return;
  }

  if (action === 'accept') {
    db.prepare(`UPDATE group_members SET status = 'accepted' WHERE id = ?`).run(joinReq.id);
    db.prepare(
      `UPDATE notifications SET status = 'accepted', is_read = 1
       WHERE user_id = ? AND actor_id = ? AND entity_id = ? AND type = 'group_join_request'`
    ).run(uid, requesterId, groupId);
  } else {
    db.prepare(`DELETE FROM group_members WHERE id = ?`).run(joinReq.id);
    db.prepare(
      `UPDATE notifications SET status = 'declined', is_read = 1
       WHERE user_id = ? AND actor_id = ? AND entity_id = ? AND type = 'group_join_request'`
    ).run(uid, requesterId, groupId);
  }

  res.json({ ok: true, action });
});

apiRouter.post('/groups/:id/events', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.id);
  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim();
  const eventTime = String(req.body.event_time || '').trim();

  if (!title || !description || !eventTime) {
    res.status(400).json({ error: 'Event title, description, and day/time are required.' });
    return;
  }

  const mem = db
    .prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`)
    .get(groupId, uid);
  if (!mem) {
    res.status(403).json({ error: 'Only group members can create events.' });
    return;
  }

  const group = db.prepare('SELECT title FROM groups WHERE id = ?').get(groupId) as { title: string };
  const eventId = uuidv4();

  db.prepare(
    `INSERT INTO group_events (id, group_id, creator_id, title, description, event_time)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(eventId, groupId, uid, title.slice(0, 120), description.slice(0, 600), eventTime);

  // Notify all other accepted members
  const members = db
    .prepare(`SELECT user_id FROM group_members WHERE group_id = ? AND status = 'accepted' AND user_id != ?`)
    .all(groupId, uid) as Array<{ user_id: string }>;

  for (const m of members) {
    createNotification({
      userId: m.user_id,
      actorId: uid,
      type: 'group_event',
      entityId: groupId,
      message: `created an event "${title}" in ${group.title}`,
      status: 'info',
    });
  }

  res.status(201).json({ id: eventId });
});

apiRouter.post('/events/:id/respond', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const eventId = String(req.params.id);
  const response = String(req.body.response || '');

  if (response !== 'going' && response !== 'not_going') {
    res.status(400).json({ error: 'Response must be going or not_going.' });
    return;
  }

  const event = db
    .prepare('SELECT group_id FROM group_events WHERE id = ?')
    .get(eventId) as { group_id: string } | undefined;
  if (!event) {
    res.status(404).json({ error: 'Event not found.' });
    return;
  }

  const mem = db
    .prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`)
    .get(event.group_id, uid);
  if (!mem) {
    res.status(403).json({ error: 'Only group members can respond to group events.' });
    return;
  }

  db.prepare(
    `INSERT INTO event_responses (event_id, user_id, response, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(event_id, user_id) DO UPDATE SET response = excluded.response, updated_at = datetime('now')`
  ).run(eventId, uid, response);

  res.json({ ok: true, response });
});

// ---------- CHATS ----------

apiRouter.get('/chats/contacts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;

  const contacts = db
    .prepare(
      `SELECT u.id, u.first_name, u.last_name, u.avatar, u.nickname, u.is_public,
              (SELECT content FROM private_messages
               WHERE (sender_id = ? AND recipient_id = u.id) OR (sender_id = u.id AND recipient_id = ?)
               ORDER BY created_at DESC LIMIT 1) as last_message,
              (SELECT created_at FROM private_messages
               WHERE (sender_id = ? AND recipient_id = u.id) OR (sender_id = u.id AND recipient_id = ?)
               ORDER BY created_at DESC LIMIT 1) as last_message_at,
              (SELECT COUNT(*) FROM private_messages
               WHERE sender_id = u.id AND recipient_id = ? AND is_read = 0) as unread_count
       FROM users u
       WHERE u.id != ?
         AND EXISTS (
           SELECT 1 FROM followers f
           WHERE f.status = 'accepted'
             AND ((f.follower_id = ? AND f.following_id = u.id) OR (f.follower_id = u.id AND f.following_id = ?))
         )
       ORDER BY COALESCE(last_message_at, '1970-01-01') DESC, u.first_name ASC`
    )
    .all(uid, uid, uid, uid, uid, uid, uid, uid);

  const groups = db
    .prepare(
      `SELECT g.id, g.title,
              (SELECT content FROM group_messages WHERE group_id = g.id ORDER BY created_at DESC LIMIT 1) as last_message,
              (SELECT created_at FROM group_messages WHERE group_id = g.id ORDER BY created_at DESC LIMIT 1) as last_message_at,
              (SELECT COUNT(*) FROM group_members WHERE group_id = g.id AND status = 'accepted') as members_count
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = ? AND gm.status = 'accepted'
       ORDER BY COALESCE(last_message_at, g.created_at) DESC`
    )
    .all(uid);

  res.json({ contacts, groups, onlineUserIds: getOnlineUserIds() });
});

apiRouter.get('/chats/private/:userId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const peerId = String(req.params.userId);

  const eligible = db
    .prepare(
      `SELECT 1 FROM followers
       WHERE status = 'accepted'
         AND ((follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?))`
    )
    .get(uid, peerId, peerId, uid);

  if (!eligible) {
    res.status(403).json({ error: 'Private chat requires at least one user to follow the other.' });
    return;
  }

  db.prepare(
    `UPDATE private_messages SET is_read = 1 WHERE sender_id = ? AND recipient_id = ? AND is_read = 0`
  ).run(peerId, uid);

  const messages = db
    .prepare(
      `SELECT m.id, m.sender_id, m.recipient_id, m.content, m.is_read, m.created_at,
              u.first_name, u.last_name, u.avatar, u.nickname
       FROM private_messages m
       JOIN users u ON u.id = m.sender_id
       WHERE (m.sender_id = ? AND m.recipient_id = ?) OR (m.sender_id = ? AND m.recipient_id = ?)
       ORDER BY m.created_at ASC
       LIMIT 150`
    )
    .all(uid, peerId, peerId, uid);

  res.json({ messages });
});

apiRouter.get('/chats/groups/:groupId', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  const groupId = String(req.params.groupId);

  const mem = db
    .prepare(`SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ? AND status = 'accepted'`)
    .get(groupId, uid);
  if (!mem) {
    res.status(403).json({ error: 'Not an accepted member of this group.' });
    return;
  }

  const messages = db
    .prepare(
      `SELECT gm.id, gm.group_id, gm.sender_id, gm.content, gm.created_at,
              u.first_name, u.last_name, u.avatar, u.nickname
       FROM group_messages gm
       JOIN users u ON u.id = gm.sender_id
       WHERE gm.group_id = ?
       ORDER BY gm.created_at ASC
       LIMIT 150`
    )
    .all(groupId);

  res.json({ messages });
});

// ---------- NOTIFICATIONS ----------

apiRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;

  const notifications = db
    .prepare(
      `SELECT n.*,
              u.first_name as actor_first_name, u.last_name as actor_last_name,
              u.avatar as actor_avatar, u.nickname as actor_nickname
       FROM notifications n
       JOIN users u ON u.id = n.actor_id
       WHERE n.user_id = ?
       ORDER BY n.created_at DESC
       LIMIT 50`
    )
    .all(uid);

  res.json({ notifications });
});

apiRouter.post('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(
    String(req.params.id),
    uid
  );
  res.json({ ok: true });
});

apiRouter.post('/notifications/read-all', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const uid = req.user!.id;
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`).run(uid);
  res.json({ ok: true });
});

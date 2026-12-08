import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'social_network.db');
const MIGRATIONS_DIR = path.resolve(process.cwd(), 'backend/pkg/db/migrations/sqlite');

let dbInstance: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!dbInstance) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    dbInstance = new Database(DB_PATH);
    dbInstance.pragma('journal_mode = WAL');
    dbInstance.pragma('foreign_keys = ON');
  }
  return dbInstance;
}

export function runMigrations(): { applied: string[]; total: number } {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.up.sql'))
    .sort();

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: string }>;
  const appliedSet = new Set(appliedRows.map((r) => r.version));
  const newlyApplied: string[] = [];

  for (const file of files) {
    const version = file.replace('.up.sql', '');
    if (appliedSet.has(version)) continue;

    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf-8');
    const tx = db.transaction(() => {
      db.exec(sql);
      db.prepare('INSERT INTO schema_migrations (version) VALUES (?)').run(version);
    });
    tx();
    newlyApplied.push(version);
  }

  return { applied: newlyApplied, total: files.length };
}

export function rollbackLastMigration(): string | null {
  const db = getDb();
  const last = db
    .prepare('SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1')
    .get() as { version: string } | undefined;

  if (!last) return null;

  const downFile = path.join(MIGRATIONS_DIR, `${last.version}.down.sql`);
  if (!fs.existsSync(downFile)) {
    throw new Error(`Missing down migration for ${last.version}`);
  }

  const sql = fs.readFileSync(downFile, 'utf-8');
  const tx = db.transaction(() => {
    db.exec(sql);
    db.prepare('DELETE FROM schema_migrations WHERE version = ?').run(last.version);
  });
  tx();
  return last.version;
}

export function seedInitialCommunity(): void {
  const db = getDb();
  const countRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (countRow.count > 0) return;

  const passwordHash = bcrypt.hashSync('commons123', 10);

  const users = [
    {
      id: 'usr-maya',
      email: 'maya@commons.social',
      first_name: 'Maya',
      last_name: 'Lin',
      date_of_birth: '1996-04-18',
      avatar: '/src/assets/images/avatar_maya_1796637241542.jpg',
      nickname: 'mayalin',
      about_me: 'Civic architect focused on timber courtyards, public libraries, and daylight studies. Always walking with a sketchbook.',
      is_public: 1,
    },
    {
      id: 'usr-marcus',
      email: 'marcus@commons.social',
      first_name: 'Marcus',
      last_name: 'Vance',
      date_of_birth: '1993-09-07',
      avatar: '/src/assets/images/avatar_marcus_1796637242392.jpg',
      nickname: 'mvance',
      about_me: 'Documentary photographer shooting medium-format street portraits and neighborhood craft studios.',
      is_public: 0,
    },
    {
      id: 'usr-elena',
      email: 'elena@commons.social',
      first_name: 'Elena',
      last_name: 'Moretti',
      date_of_birth: '1997-01-24',
      avatar: '/src/assets/images/avatar_elena_1796637243346.jpg',
      nickname: 'elenaclay',
      about_me: 'Stoneware ceramicist and botanical illustrator running weekend kiln firings in the east studio.',
      is_public: 1,
    },
    {
      id: 'usr-devon',
      email: 'devon@commons.social',
      first_name: 'Devon',
      last_name: 'Lindqvist',
      date_of_birth: '1994-11-12',
      avatar: '/src/assets/images/avatar_devon_1796637243460.jpg',
      nickname: 'devon_id',
      about_me: 'Industrial designer building repairable lighting and tactile desk instruments.',
      is_public: 1,
    },
  ];

  const tx = db.transaction(() => {
    const insertUser = db.prepare(`
      INSERT INTO users (id, email, password_hash, first_name, last_name, date_of_birth, avatar, nickname, about_me, is_public, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);

    users.forEach((u, idx) => {
      insertUser.run(
        u.id,
        u.email,
        passwordHash,
        u.first_name,
        u.last_name,
        u.date_of_birth,
        u.avatar,
        u.nickname,
        u.about_me,
        u.is_public,
        `-${14 - idx} days`
      );
    });

    const insertFollow = db.prepare(`
      INSERT INTO followers (id, follower_id, following_id, status, created_at)
      VALUES (?, ?, ?, ?, datetime('now', ?))
    `);
    insertFollow.run('flw-1', 'usr-maya', 'usr-elena', 'accepted', '-10 days');
    insertFollow.run('flw-2', 'usr-elena', 'usr-maya', 'accepted', '-9 days');
    insertFollow.run('flw-3', 'usr-devon', 'usr-maya', 'accepted', '-8 days');
    insertFollow.run('flw-4', 'usr-maya', 'usr-devon', 'accepted', '-7 days');
    insertFollow.run('flw-5', 'usr-marcus', 'usr-maya', 'accepted', '-6 days');
    insertFollow.run('flw-6', 'usr-elena', 'usr-marcus', 'accepted', '-5 days');
    insertFollow.run('flw-7', 'usr-devon', 'usr-marcus', 'pending', '-1 hours');

    const insertPost = db.prepare(`
      INSERT INTO posts (id, user_id, group_id, content, image, privacy, created_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);

    insertPost.run(
      'pst-1',
      'usr-maya',
      null,
      'Early morning light across the newly completed timber courtyard at the Eastside Community Library. Watching the olive trees cast geometric shadows across the reading benches makes two years of structural iterations worth it.',
      '/src/assets/images/post_architecture_1796637243716.jpg',
      'public',
      '-4 hours'
    );

    insertPost.run(
      'pst-2',
      'usr-elena',
      null,
      'Fresh reduction firing unloaded this morning — matte iron-speckled stoneware bowls alongside sketches for the spring tabletop series. Still deciding whether to keep the rims raw unglazed clay.',
      '/src/assets/images/post_ceramics_1796637244933.jpg',
      'public',
      '-2 hours'
    );

    insertPost.run(
      'pst-3',
      'usr-maya',
      null,
      'Follower-only studio note: sharing our acoustic timber baffle drawings later this afternoon once the engineer signs off on the ceiling span.',
      '',
      'almost_private',
      '-50 minutes'
    );

    insertPost.run(
      'pst-4',
      'usr-devon',
      null,
      'Testing a warm 2700K machined brass desk lamp prototype today. Zero glue, three standard hex bolts, completely repairable in under five minutes.',
      '',
      'public',
      '-30 minutes'
    );

    const insertLike = db.prepare(`INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)`);
    insertLike.run('pst-1', 'usr-elena');
    insertLike.run('pst-1', 'usr-devon');
    insertLike.run('pst-1', 'usr-marcus');
    insertLike.run('pst-2', 'usr-maya');
    insertLike.run('pst-2', 'usr-devon');

    const insertComment = db.prepare(`
      INSERT INTO comments (id, post_id, user_id, content, image, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertComment.run(
      'cmt-1',
      'pst-1',
      'usr-elena',
      'The proportion between the cedar beams and the cast concrete wall feels so calm. Would love to bring my sketchbook there Sunday morning.',
      '',
      '-3 hours'
    );
    insertComment.run(
      'cmt-2',
      'pst-2',
      'usr-maya',
      'Raw unglazed rims with the speckled interior glaze would be incredible.',
      '',
      '-1 hours'
    );

    const insertGroup = db.prepare(`
      INSERT INTO groups (id, creator_id, title, description, created_at)
      VALUES (?, ?, ?, ?, datetime('now', ?))
    `);
    insertGroup.run(
      'grp-urban',
      'usr-maya',
      'Urban Sketchers & Architecture',
      'Field walks, measured drawings, public-space critiques, and weekend sketching sessions around the city.',
      '-12 days'
    );
    insertGroup.run(
      'grp-craft',
      'usr-elena',
      'Tactile Craft Guild',
      'Ceramics, woodworking, bookbinding, and slow studio manufacturing. Share process photos, glaze recipes, and open studio dates.',
      '-8 days'
    );
    insertGroup.run(
      'grp-analog',
      'usr-marcus',
      'Medium Format Club',
      'Film stocks, darkroom printing notes, and quarterly community photo zines.',
      '-5 days'
    );

    const insertMember = db.prepare(`
      INSERT INTO group_members (id, group_id, user_id, role, status, invited_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertMember.run('gm-1', 'grp-urban', 'usr-maya', 'creator', 'accepted', null, '-12 days');
    insertMember.run('gm-2', 'grp-urban', 'usr-elena', 'member', 'accepted', 'usr-maya', '-11 days');
    insertMember.run('gm-3', 'grp-urban', 'usr-devon', 'member', 'accepted', 'usr-maya', '-10 days');
    insertMember.run('gm-4', 'grp-urban', 'usr-marcus', 'member', 'requested', null, '-40 minutes');

    insertMember.run('gm-5', 'grp-craft', 'usr-elena', 'creator', 'accepted', null, '-8 days');
    insertMember.run('gm-6', 'grp-craft', 'usr-maya', 'member', 'invited', 'usr-elena', '-25 minutes');
    insertMember.run('gm-7', 'grp-craft', 'usr-devon', 'member', 'accepted', 'usr-elena', '-6 days');

    insertMember.run('gm-8', 'grp-analog', 'usr-marcus', 'creator', 'accepted', null, '-5 days');
    insertMember.run('gm-9', 'grp-analog', 'usr-elena', 'member', 'accepted', 'usr-marcus', '-4 days');

    insertPost.run(
      'pst-grp-1',
      'usr-maya',
      'grp-urban',
      'Welcome to this month’s courtyard study thread! Drop your elevations or photos from the canal district below before Saturday’s walk.',
      '',
      'public',
      '-6 hours'
    );

    const insertEvent = db.prepare(`
      INSERT INTO group_events (id, group_id, creator_id, title, description, event_time, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', '+3 days'), datetime('now', '-2 hours'))
    `);
    insertEvent.run(
      'evt-1',
      'grp-urban',
      'usr-maya',
      'Saturday Morning Courtyard Sketch Walk',
      'Meet at the Eastside Library south entrance with a fountain pen or 2B pencil. Coffee and critique at 11:30.',
    );

    const insertRsvp = db.prepare(`
      INSERT INTO event_responses (event_id, user_id, response)
      VALUES (?, ?, ?)
    `);
    insertRsvp.run('evt-1', 'usr-maya', 'going');
    insertRsvp.run('evt-1', 'usr-elena', 'going');

    const insertPrivateMsg = db.prepare(`
      INSERT INTO private_messages (id, sender_id, recipient_id, content, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertPrivateMsg.run(
      'pm-1',
      'usr-elena',
      'usr-maya',
      'Hey Maya! Loved the courtyard timber photos — are we still on for the Saturday walk? ☕',
      1,
      '-90 minutes'
    );
    insertPrivateMsg.run(
      'pm-2',
      'usr-maya',
      'usr-elena',
      'Definitely! Bringing extra tracing paper and two camp stools.',
      1,
      '-80 minutes'
    );
    insertPrivateMsg.run(
      'pm-3',
      'usr-devon',
      'usr-maya',
      'Sent over the lighting mockups for the reading room whenever you have a minute.',
      0,
      '-15 minutes'
    );

    const insertGroupMsg = db.prepare(`
      INSERT INTO group_messages (id, group_id, sender_id, content, created_at)
      VALUES (?, ?, ?, ?, datetime('now', ?))
    `);
    insertGroupMsg.run(
      'gmsg-1',
      'grp-urban',
      'usr-maya',
      'Morning everyone! Weather looks clear for Saturday’s sketch walk.',
      '-45 minutes'
    );
    insertGroupMsg.run(
      'gmsg-2',
      'grp-urban',
      'usr-elena',
      'Count me in — I will bring extra watercolor postcards.',
      '-20 minutes'
    );

    const insertNotification = db.prepare(`
      INSERT INTO notifications (id, user_id, actor_id, type, entity_id, message, is_read, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    insertNotification.run(
      'ntf-1',
      'usr-maya',
      'usr-marcus',
      'group_join_request',
      'grp-urban',
      'requested to join Urban Sketchers & Architecture',
      0,
      'pending',
      '-40 minutes'
    );
    insertNotification.run(
      'ntf-2',
      'usr-maya',
      'usr-elena',
      'group_invite',
      'grp-craft',
      'invited you to join Tactile Craft Guild',
      0,
      'pending',
      '-25 minutes'
    );
    insertNotification.run(
      'ntf-3',
      'usr-marcus',
      'usr-devon',
      'follow_request',
      'flw-7',
      'requested to follow you',
      0,
      'pending',
      '-1 hours'
    );
    insertNotification.run(
      'ntf-4',
      'usr-elena',
      'usr-maya',
      'group_event',
      'grp-urban',
      'created an event "Saturday Morning Courtyard Sketch Walk" in Urban Sketchers & Architecture',
      0,
      'info',
      '-2 hours'
    );
  });

  tx();
}

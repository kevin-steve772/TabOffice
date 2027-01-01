import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { randomUUID } from "node:crypto";

const databasePath = resolve(process.env.DATABASE_PATH ?? "./data/taboffice.sqlite");
mkdirSync(dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma("journal_mode = WAL");

type Column = { name: string };
const tableExists = (name: string) => Boolean(
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name),
);
const userColumns = tableExists("users")
  ? db.pragma("table_info(users)") as Column[]
  : [];
const roomColumns = tableExists("rooms")
  ? db.pragma("table_info(rooms)") as Column[]
  : [];
const hasLegacyOffice = userColumns.some((column) => column.name === "office_name");
const hasRoomOwners = roomColumns.some((column) => column.name === "user_id");

if (hasLegacyOffice || hasRoomOwners) {
  db.pragma("foreign_keys = OFF");
  const migrateToSharedOffice = db.transaction(() => {
    db.exec(`
      CREATE TABLE users_shared (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE rooms_shared (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        capacity INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO users_shared (id, email, password_hash, created_at)
      SELECT id, email, password_hash, created_at FROM users;
    `);

    if (roomColumns.length > 0) {
      db.exec(`
        INSERT INTO rooms_shared (id, name, capacity, created_at)
        SELECT MIN(id), room_name, capacity, MIN(created_at)
        FROM (
          SELECT
            id,
            CASE name
              WHEN 'Focus room' THEN '专注间'
              WHEN 'Meeting room' THEN '会议室'
              ELSE name
            END AS room_name,
            capacity,
            created_at
          FROM rooms
        )
        GROUP BY room_name, capacity;
      `);
      db.exec("DROP TABLE rooms");
    }

    db.exec(`
      DROP TABLE users;
      ALTER TABLE users_shared RENAME TO users;
      ALTER TABLE rooms_shared RENAME TO rooms;
    `);
  });

  try {
    migrateToSharedOffice();
  } finally {
    db.pragma("foreign_keys = ON");
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    capacity INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

db.pragma("foreign_keys = ON");

if ((db.prepare("SELECT COUNT(*) AS count FROM rooms").get() as { count: number }).count === 0) {
  const addStarterRooms = db.transaction(() => {
    db.prepare("INSERT INTO rooms (id, name, capacity) VALUES (?, ?, ?)")
      .run(randomUUID(), "专注间", 1);
    db.prepare("INSERT INTO rooms (id, name, capacity) VALUES (?, ?, ?)")
      .run(randomUUID(), "会议室", 8);
  });
  addStarterRooms();
}

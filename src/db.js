const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const fs = require('fs');

const dbPath = path.join(__dirname, '..', 'data', 'debts.db');

// Đảm bảo thư mục data tồn tại
const dataDir = path.dirname(dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Không thể kết nối SQLite database:', err.message);
  } else {
    console.log('Đã kết nối SQLite database tại:', dbPath);
  }
});

// Helper promises cho sqlite3
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

// Khởi tạo các bảng
async function initDb() {
  await run(`
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS trips (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      total_amount REAL NOT NULL,
      payer_name TEXT NOT NULL,
      payer_is_guest INTEGER DEFAULT 0,
      split_mode TEXT,
      split_details_json TEXT,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS trip_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      is_guest INTEGER DEFAULT 0,
      FOREIGN KEY(trip_id) REFERENCES trips(id) ON DELETE CASCADE
    )
  `);

  await run(`
    CREATE TABLE IF NOT EXISTS debt_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trip_id INTEGER NOT NULL,
      debtor_name TEXT NOT NULL,
      debtor_is_guest INTEGER DEFAULT 0,
      creditor_name TEXT NOT NULL,
      creditor_is_guest INTEGER DEFAULT 0,
      amount REAL NOT NULL,
      is_paid INTEGER DEFAULT 0,
      paid_at DATETIME,
      notes TEXT,
      FOREIGN KEY(trip_id) REFERENCES trips(id) ON DELETE CASCADE
    )
  `);

  // Thêm thành viên mặc định nếu bảng members chưa có ai
  const memberCount = await get('SELECT COUNT(*) as count FROM members');
  if (memberCount.count === 0) {
    const defaultMembers = ['Hải', 'Tuấn', 'Linh', 'Minh', 'Phương'];
    for (const name of defaultMembers) {
      await run('INSERT OR IGNORE INTO members (name) VALUES (?)', [name]);
    }
    console.log('Đã khởi tạo thành viên mặc định:', defaultMembers);
  }
}

module.exports = {
  db,
  run,
  get,
  all,
  initDb
};

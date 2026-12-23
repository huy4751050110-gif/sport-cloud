'use strict';

// MySQL runtime adapter (`DB_DRIVER=mysql`) & SQL dump exporter.
// Default runtime uses Node's built-in `node:sqlite` for zero-setup execution.
// When `DB_DRIVER=mysql`, translates SQLite-flavored statements cleanly to MySQL 8+
// and executes synchronously via the `mysql` CLI (zero npm runtime dependencies)
// using `database/schema.mysql.sql`.

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  return "'" + String(val).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/\r/g, '\\r').replace(/\n/g, '\\n') + "'";
}

function translateSqliteToMysql(sql) {
  let out = String(sql || '').trim();
  if (/^PRAGMA\b/i.test(out)) return '';
  if (/^BEGIN\s+(IMMEDIATE|TRANSACTION)/i.test(out)) return 'START TRANSACTION';
  out = out
    .replace(/\bINSERT\s+OR\s+IGNORE\s+INTO\b/gi, 'INSERT IGNORE INTO')
    .replace(/\bINSERT\s+OR\s+REPLACE\s+INTO\b/gi, 'REPLACE INTO')
    .replace(/\bINTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT\b/gi, 'INT PRIMARY KEY AUTO_INCREMENT')
    .replace(/\bAUTOINCREMENT\b/gi, 'AUTO_INCREMENT');
  return out;
}

function bindParams(sql, params) {
  let idx = 0;
  return sql.replace(/\?/g, () => sqlLiteral(params[idx++]));
}

function createMysqlCliAdapter(cfg) {
  const baseArgs = [
    `-h${cfg.host}`,
    `-P${cfg.port}`,
    `-u${cfg.user}`,
    '--default-character-set=utf8mb4',
    '--batch',
    '--raw',
  ];
  if (cfg.password) baseArgs.push(`-p${cfg.password}`);

  const runSql = (sqlText, useDb = true) => {
    const args = useDb ? [...baseArgs, cfg.database] : [...baseArgs];
    return execFileSync(cfg.mysqlBin || 'mysql', args, {
      input: sqlText,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  };

  // Bootstrap schema from schema.mysql.sql
  const ddlPath = path.join(__dirname, 'schema.mysql.sql');
  if (fs.existsSync(ddlPath)) {
    runSql(fs.readFileSync(ddlPath, 'utf8'), false);
  }

  return {
    driver: 'mysql',
    exec(rawSql) {
      const translated = translateSqliteToMysql(rawSql);
      if (!translated) return;
      runSql(translated + ';');
    },
    prepare(rawSql) {
      const translated = translateSqliteToMysql(rawSql);
      return {
        all(...params) {
          if (!translated) return [];
          const out = runSql(bindParams(translated, params) + ';').trim();
          if (!out) return [];
          const lines = out.split(/\r?\n/);
          const headers = lines[0].split('\t');
          return lines.slice(1).map((line) => {
            const cols = line.split('\t');
            const obj = {};
            headers.forEach((h, i) => {
              const v = cols[i];
              obj[h] = v === 'NULL' ? null : (/^-?\d+(\.\d+)?$/.test(v) && !/^0\d+/.test(v) ? Number(v) : v);
            });
            return obj;
          });
        },
        get(...params) {
          return this.all(...params)[0];
        },
        run(...params) {
          if (!translated) return { changes: 0, lastInsertRowid: 0 };
          const out = runSql(`${bindParams(translated, params)}; SELECT ROW_COUNT() AS chg, LAST_INSERT_ID() AS lid;`).trim();
          const lines = out.split(/\r?\n/);
          const vals = (lines[lines.length - 1] || '0\t0').split('\t');
          return { changes: Number(vals[0] || 0), lastInsertRowid: Number(vals[1] || 0) };
        },
      };
    },
  };
}

function exportMysqlDump(sqliteDb) {
  const ddlPath = path.join(__dirname, 'schema.mysql.sql');
  const ddl = fs.existsSync(ddlPath) ? fs.readFileSync(ddlPath, 'utf8') : '';

  const tables = [
    'LoaiSan', 'SanBai', 'KhungGio_Gia', 'User', 'TaiKhoan', 'DichVu',
    'GoiTap', 'HoiVien', 'LichDat', 'HoaDon', 'ChiTietHoaDonDichVu',
    'DoanhThu', 'DanhGia', 'MaGiamGia', 'SanYeuThich', 'LichLap',
    'ChiaTienNhom', 'PhanCaTuan',
  ];

  const chunks = [
    '-- Sport Cloud Live MySQL Export Dump',
    `-- Generated at: ${new Date().toISOString()}`,
    'SET NAMES utf8mb4;',
    'SET FOREIGN_KEY_CHECKS = 0;',
    ddl,
  ];

  for (const tbl of tables) {
    let rows = [];
    try { rows = sqliteDb.prepare(`SELECT * FROM ${tbl}`).all(); } catch { continue; }
    if (rows.length === 0) continue;
    const cols = Object.keys(rows[0]).map((c) => `\`${c}\``).join(', ');
    chunks.push(`\n-- Data for \`${tbl}\` (${rows.length} rows)`);
    for (const r of rows) {
      const vals = Object.keys(rows[0]).map((k) => sqlLiteral(r[k])).join(', ');
      chunks.push(`REPLACE INTO \`${tbl}\` (${cols}) VALUES (${vals});`);
    }
  }

  chunks.push('\nSET FOREIGN_KEY_CHECKS = 1;\n');
  return chunks.join('\n');
}

function getMysqlConfigFromEnv() {
  return {
    driver: (process.env.DB_DRIVER || 'sqlite').toLowerCase(),
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || 'sport_cloud',
    mysqlBin: process.env.MYSQL_BIN || 'mysql',
  };
}

module.exports = {
  sqlLiteral,
  translateSqliteToMysql,
  bindParams,
  createMysqlCliAdapter,
  exportMysqlDump,
  getMysqlConfigFromEnv,
};

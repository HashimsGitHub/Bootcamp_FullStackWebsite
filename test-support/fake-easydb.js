// Provides an in-memory EasyDB replacement for permission tests.

import { EasyDBError } from '../server/easydb.js';

export class FakeEasyDB {
  constructor() {
    this.users = [];
    this.teams = [];
    this.team_members = [];
    this.fixtures = [];
    this.news = [];
    this.documents = new Map();
    this.schemas = new Map();
  }

  async listTables() {
    return { success: true, count: this.schemas.size, tables: [...this.schemas.keys()].map((name) => ({ name })) };
  }

  async createTable(table, columns) {
    if (this.schemas.has(table)) throw new EasyDBError(400);
    this.schemas.set(table, structuredClone(columns));
    if (!Array.isArray(this[table])) this[table] = [];
    return { success: true };
  }

  async select(table, columns, where = {}, options = {}) {
    const records = this[table];
    if (!Array.isArray(records)) throw new Error(`Unknown fake table: ${table}`);
    let rows = records.filter((row) => Object.entries(where).every(([key, condition]) => {
      if (condition && typeof condition === 'object' && 'in' in condition) {
        return condition.in.includes(row[key]);
      }
      return row[key] === condition;
    }));

    if (options.orderBy) {
      const direction = options.order === 'desc' ? -1 : 1;
      rows = [...rows].sort((a, b) => String(a[options.orderBy]).localeCompare(String(b[options.orderBy])) * direction);
    }
    if (options.limit) rows = rows.slice(0, options.limit);
    return { success: true, rows: rows.map((row) => Object.fromEntries(columns.map((key) => [key, row[key]]))) };
  }

  async insertRows(table, rows) {
    const records = this[table];
    if (!Array.isArray(records)) throw new Error(`Unknown fake table: ${table}`);
    const primaryKey = table === 'users' ? 'username' : 'id';
    for (const row of rows) {
      if (records.some((current) => current[primaryKey] === row[primaryKey])) {
        throw new EasyDBError(400);
      }
    }
    records.push(...structuredClone(rows));
    return { success: true };
  }

  async updateRows(table, set, where) {
    if (!where || !Object.keys(where).length) throw new Error('Fake update requires a where clause.');
    const records = this[table];
    if (!Array.isArray(records)) throw new Error(`Unknown fake table: ${table}`);
    let count = 0;
    for (const row of records) {
      if (Object.entries(where).every(([key, value]) => row[key] === value)) {
        Object.assign(row, structuredClone(set));
        count += 1;
      }
    }
    return { success: true, count };
  }

  async deleteRows(table, where) {
    if (!where || !Object.keys(where).length) throw new Error('Fake delete requires a where clause.');
    const records = this[table];
    if (!Array.isArray(records)) throw new Error(`Unknown fake table: ${table}`);
    const remaining = records.filter((row) => !Object.entries(where).every(([key, value]) => row[key] === value));
    const count = records.length - remaining.length;
    this[table] = remaining;
    return { success: true, count };
  }

  async sqlBatch(statements) {
    const tables = structuredClone({
      users: this.users,
      teams: this.teams,
      team_members: this.team_members,
      fixtures: this.fixtures,
      news: this.news
    });

    try {
      for (const statement of statements) {
        const match = statement.sql.match(/^DELETE FROM ([a-z_]+) WHERE ([a-z_]+) = \?$/);
        if (match) {
          const [, table, column] = match;
          const value = statement.args[0];
          const rows = this[table];
          if (!Array.isArray(rows)) throw new Error(`Unknown fake table: ${table}`);
          this[table] = rows.filter((row) => row[column] !== value);
          continue;
        }

        if (statement.sql === 'UPDATE teams SET coach_username = ? WHERE coach_username = ?') {
          for (const team of this.teams) {
            if (team.coach_username === statement.args[1]) {
              team.coach_username = statement.args[0];
            }
          }
          continue;
        }

        throw new Error('Unexpected fake SQL statement.');
      }
      return { success: true };
    } catch (error) {
      Object.assign(this, tables);
      throw error;
    }
  }

  async findDocument(collection, id) {
    const documents = this.documents.get(collection) || [];
    const found = id ? documents.filter((document) => document._id === id) : documents;
    return {
      success: true,
      count: found.length,
      documents: structuredClone(found)
    };
  }

  async insertDocument(collection, id, data) {
    const documents = this.documents.get(collection) || [];
    const next = documents.filter((document) => document._id !== id);
    next.push({ ...structuredClone(data), _id: id });
    this.documents.set(collection, next);
    return { success: true };
  }

  async updateDocument(collection, id, data) {
    const documents = this.documents.get(collection) || [];
    const next = documents.filter((document) => document._id !== id);
    next.push({ ...structuredClone(data), _id: id });
    this.documents.set(collection, next);
    return { success: true };
  }

  async deleteDocument(collection, id) {
    const documents = this.documents.get(collection) || [];
    this.documents.set(collection, documents.filter((document) => document._id !== id));
    return { success: true };
  }

  async uploadMedia() {
    return { success: true };
  }

  async downloadMedia() {
    return Buffer.from('fake image');
  }

  async deleteMedia() {
    return { success: true };
  }

  async listMedia() {
    return { success: true, files: [] };
  }
}

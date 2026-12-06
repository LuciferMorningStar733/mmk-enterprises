/**
 * Portable D1-compatible database adapter for Turso/libSQL HTTP v2 pipeline API.
 * Allows running MMK's D1 SQL queries on Netlify Functions or Node without rewriting SQL.
 */

function toLibsqlArg(value) {
  if (value === null || value === undefined) return { type: 'null' };
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return { type: 'integer', value: String(value) };
    return { type: 'float', value };
  }
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' };
  if (value instanceof Uint8Array) {
    let bin = '';
    for (let i = 0; i < value.length; i += 0x8000) bin += String.fromCharCode(...value.subarray(i, i + 0x8000));
    return { type: 'blob', base64: btoa(bin) };
  }
  return { type: 'text', value: String(value) };
}

function fromLibsqlCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  if (cell.type === 'blob') return Uint8Array.from(atob(cell.base64), (c) => c.charCodeAt(0));
  return cell.value;
}

function parseResult(result) {
  if (result.type === 'error') {
    throw new Error(result.error?.message || 'Database query failed');
  }
  const res = result.response?.result;
  if (!res) return { results: [], meta: { changes: 0 } };
  const cols = (res.cols || []).map((c) => c.name);
  const rows = (res.rows || []).map((row) => {
    const obj = {};
    for (let i = 0; i < cols.length; i++) obj[cols[i]] = fromLibsqlCell(row[i]);
    return obj;
  });
  return {
    results: rows,
    meta: { changes: res.affected_row_count ?? 0 },
  };
}

export function createTursoD1Adapter(databaseUrl, authToken) {
  const httpUrl = databaseUrl.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '') + '/v2/pipeline';

  async function executePipeline(requests) {
    const res = await fetch(httpUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    });
    if (!res.ok) {
      throw new Error(`Turso HTTP error ${res.status}`);
    }
    const payload = await res.json();
    return (payload.results || []).map(parseResult);
  }

  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      const [out] = await executePipeline([
        { type: 'execute', stmt: { sql: this.sql, args: this.args.map(toLibsqlArg) } },
        { type: 'close' },
      ]);
      return out.results[0] || null;
    }
    async all() {
      const [out] = await executePipeline([
        { type: 'execute', stmt: { sql: this.sql, args: this.args.map(toLibsqlArg) } },
        { type: 'close' },
      ]);
      return { results: out.results };
    }
    async run() {
      const [out] = await executePipeline([
        { type: 'execute', stmt: { sql: this.sql, args: this.args.map(toLibsqlArg) } },
        { type: 'close' },
      ]);
      return out;
    }
  }

  return {
    prepare(sql) {
      return new Statement(sql);
    },
    async batch(statements) {
      const reqs = [
        { type: 'execute', stmt: { sql: 'BEGIN' } },
        ...statements.map((s) => ({
          type: 'execute',
          stmt: { sql: s.sql, args: s.args.map(toLibsqlArg) },
        })),
        { type: 'execute', stmt: { sql: 'COMMIT' } },
        { type: 'close' },
      ];
      const results = await executePipeline(reqs);
      return results.slice(1, -2);
    },
  };
}

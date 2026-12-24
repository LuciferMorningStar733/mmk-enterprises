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
      if (!statements.length) return [];
      // A plain pipeline executes COMMIT even after a failed statement.
      // Hrana conditional batch commits only if every preceding step succeeded.
      const steps = [{ stmt: { sql: 'BEGIN IMMEDIATE' } }];
      for (const s of statements) steps.push({
        condition: { type: 'ok', step: steps.length - 1 },
        stmt: { sql: s.sql, args: s.args.map(toLibsqlArg) },
      });
      const commit = steps.length;
      steps.push({condition:{type:'ok',step:commit-1},stmt:{sql:'COMMIT'}});
      steps.push({condition:{type:'and',conds:[{type:'ok',step:0},{type:'not',cond:{type:'ok',step:commit}}]},stmt:{sql:'ROLLBACK'}});
      const res = await fetch(httpUrl, {
        method:'POST', headers:{Authorization:`Bearer ${authToken}`,'Content-Type':'application/json'},
        body:JSON.stringify({requests:[{type:'batch',batch:{steps}},{type:'close'}]}),
      });
      if(!res.ok)throw new Error(`Turso HTTP error ${res.status}`);
      const payload=await res.json(),out=payload.results?.[0];
      if(out?.type!=='ok'||out.response?.type!=='batch')throw new Error('Database transaction failed');
      const result=out.response.result;
      if(!result?.step_results?.[commit] || result.step_errors?.some(Boolean))throw new Error('Database transaction failed');
      return result.step_results.slice(1,commit).map(value=>parseResult({type:'ok',response:{result:value}}));
    },
  };
}

/**
 * Reserved Supabase REST sync adapter (PostgREST).
 *
 * Expected table schema in Supabase (optional, for future cloud sync):
 *   create table if not exists public.myspeak_progress (
 *     user_id text primary key,
 *     payload jsonb not null,
 *     updated_at timestamptz not null default now()
 *   );
 */
export class SupabaseSyncAdapter {
  constructor({ url = '', anonKey = '', table = 'myspeak_progress', userId = 'default-device' } = {}) {
    this.table = table;
    this.userId = userId;
    this.configure({ url, anonKey });
  }

  configure({ url = '', anonKey = '' } = {}) {
    this.url = (url || '').trim().replace(/\/+$/, '');
    this.anonKey = (anonKey || '').trim();
  }

  isConfigured() {
    return Boolean(this.url && this.anonKey);
  }

  _headers(extra = {}) {
    return {
      apikey: this.anonKey,
      Authorization: `Bearer ${this.anonKey}`,
      'Content-Type': 'application/json',
      ...extra
    };
  }

  async pullProgress() {
    if (!this.isConfigured()) {
      throw new Error('尚未設定 Supabase URL 或 Anon Key。');
    }
    const endpoint = `${this.url}/rest/v1/${this.table}?user_id=eq.${encodeURIComponent(this.userId)}&select=payload,updated_at`;
    const res = await fetch(endpoint, { headers: this._headers() });
    if (!res.ok) {
      throw new Error(`Supabase 讀取失敗 (${res.status})`);
    }
    const rows = await res.json();
    return rows?.[0] || null;
  }

  async pushProgress(state) {
    if (!this.isConfigured()) {
      throw new Error('尚未設定 Supabase URL 或 Anon Key。');
    }
    const endpoint = `${this.url}/rest/v1/${this.table}`;
    const body = {
      user_id: this.userId,
      payload: {
        progress: state.progress,
        errorBank: state.errorBank
      },
      updated_at: state.updatedAt || new Date().toISOString()
    };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: this._headers({ Prefer: 'resolution=merge-duplicates,return=representation' }),
      body: JSON.stringify(body)
    });
    if (!res.ok) {
      throw new Error(`Supabase 上傳失敗 (${res.status})`);
    }
    return res.json();
  }

  async sync(state) {
    if (!this.isConfigured()) {
      return { status: 'not_configured', message: '目前使用本地 LocalStorage；填入 Supabase 資料後即可啟用雲端同步。' };
    }
    const remote = await this.pullProgress();
    const localTime = Date.parse(state.updatedAt || 0) || 0;
    const remoteTime = remote?.updated_at ? Date.parse(remote.updated_at) || 0 : 0;

    if (remote && remoteTime > localTime && remote.payload) {
      state.progress = remote.payload.progress || state.progress;
      state.errorBank = remote.payload.errorBank || state.errorBank;
      state.updatedAt = remote.updated_at;
      return { status: 'pulled', message: '已從 Supabase 拉取較新學習進度。', state };
    }

    await this.pushProgress(state);
    return { status: 'pushed', message: '已將本地進度同步至 Supabase。', state };
  }
}

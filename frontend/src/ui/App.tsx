import React, { useEffect, useMemo, useState } from 'react';

interface EmailItem {
  id: string;
  accountId: string;
  folder: string;
  subject: string;
  from: string;
  date: string;
  classification?: string;
}

interface SearchResponse {
  total: { value: number } | number;
  items: EmailItem[];
}

const API = import.meta.env.VITE_API_URL || 'http://localhost:4000';

export const App: React.FC = () => {
  const [q, setQ] = useState('');
  const [accountId, setAccountId] = useState('');
  const [folder, setFolder] = useState('');
  const [classification, setClassification] = useState('');
  const [items, setItems] = useState<EmailItem[]>([]);
  const [total, setTotal] = useState(0);
  const [meta, setMeta] = useState<{ accounts: string[]; folders: string[] }>({ accounts: [], folders: [] });
  const [selected, setSelected] = useState<EmailItem | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [suggestion, setSuggestion] = useState('');

  useEffect(() => {
    fetch(`${API}/api/meta`).then((r) => r.json()).then((r) => setMeta({ accounts: r.indexed.accounts, folders: r.indexed.folders }));
  }, []);

  const params = useMemo(() => new URLSearchParams({ q, accountId, folder, classification }), [q, accountId, folder, classification]);

  const runSearch = () => {
    fetch(`${API}/api/emails?${params}`).then((r) => r.json()).then((r: SearchResponse) => {
      setItems(r.items);
      setTotal(typeof r.total === 'number' ? r.total : r.total.value);
    });
  };

  useEffect(() => { runSearch(); }, [params.toString()]);

  const open = async (id: string) => {
    const r = await fetch(`${API}/api/emails/${id}`).then((r) => r.json());
    setDetail(r);
    setSelected(items.find((i) => i.id === id) || null);
  };

  const label = async (id: string, classification: string) => {
    await fetch(`${API}/api/emails/${id}/label`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ classification }) });
    runSearch();
  };

  const suggest = async () => {
    if (!detail) return;
    const r = await fetch(`${API}/api/suggest-reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: detail.text }) }).then((r) => r.json());
    setSuggestion(r.suggestion);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 1fr', height: '100vh', fontFamily: 'Inter, system-ui, Arial' }}>
      <aside style={{ borderRight: '1px solid #e5e7eb', padding: 12 }}>
        <h3>Filters</h3>
        <div>
          <input placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: '100%', padding: 8 }} />
        </div>
        <div style={{ marginTop: 8 }}>
          <label>Account</label>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} style={{ width: '100%', padding: 8 }}>
            <option value="">All</option>
            {meta.accounts.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </div>
        <div style={{ marginTop: 8 }}>
          <label>Folder</label>
          <select value={folder} onChange={(e) => setFolder(e.target.value)} style={{ width: '100%', padding: 8 }}>
            <option value="">All</option>
            {meta.folders.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </div>
        <div style={{ marginTop: 8 }}>
          <label>Category</label>
          <select value={classification} onChange={(e) => setClassification(e.target.value)} style={{ width: '100%', padding: 8 }}>
            <option value="">All</option>
            {['Interested', 'Meeting Booked', 'Not Interested', 'Spam', 'Out of Office', 'Uncategorized'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <button onClick={runSearch} style={{ marginTop: 12, padding: '8px 12px' }}>Search</button>
      </aside>

      <main style={{ borderRight: '1px solid #e5e7eb', overflow: 'auto' }}>
        <div style={{ padding: 12, borderBottom: '1px solid #e5e7eb' }}>
          <strong>{total}</strong> results
        </div>
        {items.map((e) => (
          <div key={e.id} onClick={() => open(e.id)} style={{ padding: 12, borderBottom: '1px solid #f3f4f6', cursor: 'pointer' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{e.subject || '(no subject)'}</div>
                <div style={{ color: '#6b7280', fontSize: 12 }}>{e.from} — {new Date(e.date).toLocaleString()}</div>
              </div>
              <div style={{ fontSize: 12, color: '#374151' }}>{e.classification || 'Uncategorized'}</div>
            </div>
          </div>
        ))}
      </main>

      <section style={{ overflow: 'auto' }}>
        {detail ? (
          <div style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0 }}>{detail.subject || '(no subject)'}</h3>
              <select value={detail.classification || ''} onChange={(e) => label(detail.id, e.target.value)}>
                {['Interested','Meeting Booked','Not Interested','Spam','Out of Office','Uncategorized'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div style={{ color: '#6b7280', fontSize: 12, marginTop: 4 }}>{detail.from} → {detail.to?.join(', ')}</div>
            <div style={{ whiteSpace: 'pre-wrap', marginTop: 12, lineHeight: 1.5 }}>{detail.text}</div>

            <div style={{ marginTop: 16 }}>
              <button onClick={suggest} style={{ padding: '8px 12px' }}>Suggest Reply</button>
              {suggestion && (
                <div style={{ marginTop: 8, padding: 12, background: '#f9fafb', border: '1px solid #e5e7eb', borderRadius: 6 }}>
                  {suggestion}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div style={{ padding: 12 }}>Select an email to view</div>
        )}
      </section>
    </div>
  );
};

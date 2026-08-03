'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import styles from './marketing.module.css';

interface Campaign {
  id: string;
  name: string;
  subject: string;
  bodyText: string;
  type: string;
  status: string;
  targetSegment?: string;
  scheduledAt?: string;
  sentAt?: string;
  recipientCount: number;
  openCount: number;
  createdAt: string;
  logs: Array<{ recipientEmail: string; status: string; sentAt: string }>;
}

interface Templates {
  [key: string]: { subject: string; bodyText: string };
}

const CAMPAIGN_TYPES = [
  { value: 'PROMOTIONAL', label: '🏷️ Promotional', color: '#e8a045' },
  { value: 'WIN_BACK', label: '💜 Win-Back', color: '#9b59b6' },
  { value: 'BIRTHDAY', label: '🎂 Birthday', color: '#ef4444' },
  { value: 'LOYALTY_REWARD', label: '⭐ Loyalty Reward', color: '#22c55e' },
  { value: 'ANNOUNCEMENT', label: '📣 Announcement', color: '#2980b9' },
];

const STATUS_COLORS: Record<string, string> = {
  DRAFT: '#666',
  SCHEDULED: '#2980b9',
  SENT: '#22c55e',
  CANCELLED: '#ef4444',
};

export default function MarketingPage() {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [templates, setTemplates] = useState<Templates>({});
  const [loading, setLoading] = useState(true);
  const [branchId, setBranchId] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [dispatching, setDispatching] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const [form, setForm] = useState({
    name: '',
    subject: '',
    bodyText: '',
    type: 'PROMOTIONAL',
    targetIsVip: false,
    targetMinVisits: '',
    targetMaxDays: '',
    scheduledAt: '',
  });

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchData = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) { router.push('/login'); return; }
    try {
      const branchRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/restaurant/branches`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const branchData = await branchRes.json();
      const bid = branchData.branches?.[0]?.id;
      if (!bid) return;
      setBranchId(bid);

      const [campRes, tmplRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/marketing/campaigns?branchId=${bid}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/marketing/templates`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
      ]);

      if (campRes.ok) { const d = await campRes.json(); setCampaigns(d.campaigns || []); }
      if (tmplRes.ok) { const d = await tmplRes.json(); setTemplates(d.templates || {}); }
    } catch (e) {
      console.error(e);
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const applyTemplate = (type: string) => {
    const tmpl = templates[type];
    if (tmpl) {
      setForm(f => ({ ...f, type, subject: tmpl.subject, bodyText: tmpl.bodyText }));
    } else {
      setForm(f => ({ ...f, type }));
    }
  };

  const createCampaign = async () => {
    const token = localStorage.getItem('token');
    if (!form.name || !form.subject || !form.bodyText) {
      showToast('Please fill in name, subject, and body text', 'error'); return;
    }

    const targetSegment: any = {};
    if (form.targetIsVip) targetSegment.isVip = true;
    if (form.targetMinVisits) targetSegment.minVisits = parseInt(form.targetMinVisits);
    if (form.targetMaxDays) targetSegment.maxDaysSinceVisit = parseInt(form.targetMaxDays);

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/marketing/campaigns`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId,
        name: form.name,
        subject: form.subject,
        bodyText: form.bodyText,
        type: form.type,
        targetSegment: Object.keys(targetSegment).length > 0 ? targetSegment : undefined,
        scheduledAt: form.scheduledAt || undefined,
      }),
    });

    if (res.ok) {
      showToast('Campaign created successfully ✓');
      setShowForm(false);
      setForm({ name: '', subject: '', bodyText: '', type: 'PROMOTIONAL', targetIsVip: false, targetMinVisits: '', targetMaxDays: '', scheduledAt: '' });
      fetchData();
    } else {
      showToast('Failed to create campaign', 'error');
    }
  };

  const dispatchCampaign = async (id: string) => {
    const token = localStorage.getItem('token');
    setDispatching(id);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/marketing/campaigns/${id}/dispatch`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok) {
        showToast(`📧 Campaign sent to ${data.sent} recipients!`);
        fetchData();
      } else {
        showToast(data.message || 'Dispatch failed', 'error');
      }
    } finally { setDispatching(null); }
  };

  const getTypeInfo = (type: string) => CAMPAIGN_TYPES.find(t => t.value === type) || CAMPAIGN_TYPES[0];

  if (loading) {
    return (
      <div className={styles.loadingScreen}>
        <div className={styles.loadingSpinner} />
        <p>Loading Marketing Hub...</p>
      </div>
    );
  }

  const totalSent = campaigns.filter(c => c.status === 'SENT').reduce((s, c) => s + c.recipientCount, 0);
  const totalCampaigns = campaigns.length;
  const sentCampaigns = campaigns.filter(c => c.status === 'SENT').length;

  return (
    <div className={styles.page}>
      {toast && <div className={`${styles.toast} ${styles[toast.type]}`}>{toast.message}</div>}

      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button className={styles.backBtn} onClick={() => router.push('/dashboard')}>← Dashboard</button>
          <div>
            <h1 className={styles.title}>📣 Marketing Hub</h1>
            <p className={styles.subtitle}>Create, target, and dispatch email campaigns</p>
          </div>
        </div>
        <button className={styles.createBtn} onClick={() => setShowForm(true)}>+ New Campaign</button>
      </header>

      {/* Stats */}
      <div className={styles.statsGrid}>
        <div className={styles.statCard}>
          <span className={styles.statIcon}>📋</span>
          <div>
            <p className={styles.statValue}>{totalCampaigns}</p>
            <p className={styles.statLabel}>Total Campaigns</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statIcon}>✅</span>
          <div>
            <p className={styles.statValue}>{sentCampaigns}</p>
            <p className={styles.statLabel}>Campaigns Sent</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statIcon}>📧</span>
          <div>
            <p className={styles.statValue}>{totalSent.toLocaleString()}</p>
            <p className={styles.statLabel}>Total Emails Sent</p>
          </div>
        </div>
        <div className={styles.statCard}>
          <span className={styles.statIcon}>📊</span>
          <div>
            <p className={styles.statValue}>{campaigns.filter(c => c.status === 'DRAFT').length}</p>
            <p className={styles.statLabel}>Drafts</p>
          </div>
        </div>
      </div>

      {/* Campaign List */}
      <div className={styles.content}>
        <h2 className={styles.sectionTitle}>All Campaigns</h2>

        {campaigns.length === 0 ? (
          <div className={styles.emptyState}>
            <span className={styles.emptyIcon}>📭</span>
            <h3>No campaigns yet</h3>
            <p>Create your first campaign to start engaging customers</p>
            <button className={styles.createBtn} onClick={() => setShowForm(true)}>Create Campaign</button>
          </div>
        ) : (
          <div className={styles.campaignGrid}>
            {campaigns.map(c => {
              const typeInfo = getTypeInfo(c.type);
              return (
                <div key={c.id} className={styles.campaignCard} style={{ borderColor: `${typeInfo.color}22` }}>
                  <div className={styles.cardHeader}>
                    <span className={styles.campType} style={{ color: typeInfo.color, borderColor: `${typeInfo.color}44`, background: `${typeInfo.color}11` }}>
                      {typeInfo.label}
                    </span>
                    <span className={styles.campStatus} style={{ color: STATUS_COLORS[c.status] }}>
                      {c.status}
                    </span>
                  </div>

                  <h3 className={styles.campName}>{c.name}</h3>
                  <p className={styles.campSubject}>Subject: {c.subject}</p>
                  <p className={styles.campBody}>{c.bodyText.substring(0, 120)}...</p>

                  <div className={styles.campMeta}>
                    {c.status === 'SENT' ? (
                      <>
                        <span className={styles.metaItem}>📧 {c.recipientCount} recipients</span>
                        <span className={styles.metaItem}>📅 {c.sentAt ? new Date(c.sentAt).toLocaleDateString() : '—'}</span>
                      </>
                    ) : (
                      <span className={styles.metaItem}>📅 Created {new Date(c.createdAt).toLocaleDateString()}</span>
                    )}
                  </div>

                  {c.status === 'DRAFT' && (
                    <button
                      className={styles.dispatchBtn}
                      onClick={() => dispatchCampaign(c.id)}
                      disabled={dispatching === c.id}
                    >
                      {dispatching === c.id ? '⏳ Sending...' : '🚀 Send Campaign'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Campaign Modal */}
      {showForm && (
        <div className={styles.modalOverlay} onClick={() => setShowForm(false)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <button className={styles.modalClose} onClick={() => setShowForm(false)}>×</button>
            <h2 className={styles.modalTitle}>✨ New Campaign</h2>

            {/* Type Selector */}
            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Campaign Type</label>
              <div className={styles.typeGrid}>
                {CAMPAIGN_TYPES.map(t => (
                  <button
                    key={t.value}
                    className={`${styles.typeBtn} ${form.type === t.value ? styles.typeBtnActive : ''}`}
                    style={form.type === t.value ? { borderColor: t.color, background: `${t.color}15`, color: t.color } : {}}
                    onClick={() => applyTemplate(t.value)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <p className={styles.templateHint}>Selecting a type auto-fills the template below</p>
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Campaign Name *</label>
              <input className={styles.input} value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Summer Promo 2025" />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Email Subject *</label>
              <input className={styles.input} value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} placeholder="e.g. 🍽️ Special Offer Just For You!" />
            </div>

            <div className={styles.fieldGroup}>
              <label className={styles.fieldLabel}>Email Body *</label>
              <textarea className={styles.textarea} rows={8} value={form.bodyText} onChange={e => setForm(f => ({ ...f, bodyText: e.target.value }))} placeholder="Write your email body here..." />
            </div>

            {/* Audience Targeting */}
            <div className={styles.targetSection}>
              <h3 className={styles.targetTitle}>🎯 Audience Targeting</h3>
              <div className={styles.targetGrid}>
                <label className={styles.checkboxLabel}>
                  <input type="checkbox" checked={form.targetIsVip} onChange={e => setForm(f => ({ ...f, targetIsVip: e.target.checked }))} />
                  VIP members only
                </label>
                <div className={styles.targetField}>
                  <label className={styles.fieldLabel}>Min. Visit Count</label>
                  <input className={styles.inputSm} type="number" min="0" value={form.targetMinVisits} onChange={e => setForm(f => ({ ...f, targetMinVisits: e.target.value }))} placeholder="e.g. 3" />
                </div>
                <div className={styles.targetField}>
                  <label className={styles.fieldLabel}>Active in Last N Days</label>
                  <input className={styles.inputSm} type="number" min="1" value={form.targetMaxDays} onChange={e => setForm(f => ({ ...f, targetMaxDays: e.target.value }))} placeholder="e.g. 90" />
                </div>
              </div>
              <p className={styles.targetHint}>💡 Leave all blank to send to all customers with emails</p>
            </div>

            <div className={styles.formActions}>
              <button className={styles.saveBtn} onClick={createCampaign}>💾 Save as Draft</button>
              <button className={styles.cancelBtn} onClick={() => setShowForm(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

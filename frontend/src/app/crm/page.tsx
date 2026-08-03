'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import styles from './crm.module.css';

interface CustomerProfile {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  isVip: boolean;
  tags?: string;
  notes?: string;
  visitCount: number;
  totalSpend: number;
  loyaltyPoints: number;
  lifetimeValue: number;
  lastVisitDate?: string;
  createdAt: string;
  user?: { email: string; role: string };
  stats: {
    totalReservations: number;
    completedVisits: number;
    noShows: number;
    cancellations: number;
    noShowRate: number;
    avgRating: number | null;
  };
  feedbackReviews: Array<{ rating: number; sentimentScore: string; createdAt: string }>;
}

interface CRMStats {
  totalProfiles: number;
  vipCount: number;
  highRiskCount: number;
  topSpenders: Array<{ name: string; totalSpend: number; loyaltyPoints: number; isVip: boolean }>;
}

const TAG_OPTIONS = ['Regular', 'Birthday', 'Anniversary', 'VIP Guest', 'Allergic-Nuts', 'Allergic-Gluten', 'Vegetarian', 'Vegan', 'Corporate', 'Event Planner'];

export default function CRMPage() {
  const router = useRouter();
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [stats, setStats] = useState<CRMStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterVip, setFilterVip] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerProfile | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editData, setEditData] = useState<{ isVip: boolean; tags: string[]; notes: string; loyaltyPoints: number }>({
    isVip: false, tags: [], notes: '', loyaltyPoints: 0
  });
  const [awardPoints, setAwardPoints] = useState('');
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [branchId, setBranchId] = useState('');
  const [activeTab, setActiveTab] = useState<'customers' | 'sentiment'>('customers');
  const [sentimentDash, setSentimentDash] = useState<any>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchData = useCallback(async () => {
    const token = localStorage.getItem('token');
    if (!token) { router.push('/login'); return; }
    try {
      setLoading(true);

      // Get branch from API
      const branchRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/restaurant/branches`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const branchData = await branchRes.json();
      const bid = branchData.branches?.[0]?.id;
      if (!bid) return;
      setBranchId(bid);

      const [custRes, statsRes, sentRes] = await Promise.all([
        fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/crm/customers?branchId=${bid}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/crm/stats?branchId=${bid}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
        fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/crm/sentiment/${bid}`, {
          headers: { Authorization: `Bearer ${token}` }
        }),
      ]);

      if (custRes.ok) { const d = await custRes.json(); setCustomers(d.customers || []); }
      if (statsRes.ok) setStats(await statsRes.json());
      if (sentRes.ok) setSentimentDash(await sentRes.json());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openCustomer = (c: CustomerProfile) => {
    setSelectedCustomer(c);
    setEditData({
      isVip: c.isVip,
      tags: c.tags ? JSON.parse(c.tags) : [],
      notes: c.notes || '',
      loyaltyPoints: c.loyaltyPoints,
    });
    setEditMode(false);
  };

  const saveCustomer = async () => {
    if (!selectedCustomer) return;
    const token = localStorage.getItem('token');
    setSaving(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/crm/customers/${selectedCustomer.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(editData),
      });
      if (res.ok) {
        showToast('Customer profile updated ✓');
        setEditMode(false);
        await fetchData();
      }
    } finally { setSaving(false); }
  };

  const doAwardPoints = async () => {
    if (!selectedCustomer || !awardPoints) return;
    const token = localStorage.getItem('token');
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/crm/customers/${selectedCustomer.id}/award-points`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ points: parseInt(awardPoints) }),
    });
    if (res.ok) {
      showToast(`${awardPoints} loyalty points awarded ✓`);
      setAwardPoints('');
      fetchData();
    }
  };

  const filteredCustomers = customers.filter(c => {
    const matchSearch = !searchQuery || c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.email?.toLowerCase().includes(searchQuery.toLowerCase()) || c.phone?.includes(searchQuery);
    const matchVip = !filterVip || c.isVip;
    return matchSearch && matchVip;
  });

  const getRiskColor = (rate: number) => rate >= 40 ? '#ef4444' : rate >= 20 ? '#f59e0b' : '#22c55e';
  const getSentimentColor = (s: string) => s === 'Positive' ? '#22c55e' : s === 'Negative' ? '#ef4444' : '#f59e0b';

  if (loading) {
    return (
      <div className={styles.loadingScreen}>
        <div className={styles.loadingSpinner} />
        <p>Loading CRM Dashboard...</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {toast && <div className={`${styles.toast} ${styles[toast.type]}`}>{toast.message}</div>}

      {/* Header */}
      <header className={styles.header}>
        <div className={styles.headerLeft}>
          <button className={styles.backBtn} onClick={() => router.push('/dashboard')}>← Dashboard</button>
          <div>
            <h1 className={styles.title}>👥 Customer CRM</h1>
            <p className={styles.subtitle}>Manage profiles, loyalty, and relationships</p>
          </div>
        </div>
        <div className={styles.headerTabs}>
          <button className={`${styles.tab} ${activeTab === 'customers' ? styles.tabActive : ''}`} onClick={() => setActiveTab('customers')}>Customer Profiles</button>
          <button className={`${styles.tab} ${activeTab === 'sentiment' ? styles.tabActive : ''}`} onClick={() => setActiveTab('sentiment')}>🧠 AI Sentiment</button>
        </div>
      </header>

      {/* Stats Cards */}
      {stats && (
        <div className={styles.statsGrid}>
          <div className={styles.statCard}>
            <span className={styles.statIcon}>👥</span>
            <div>
              <p className={styles.statValue}>{stats.totalProfiles}</p>
              <p className={styles.statLabel}>Total Customers</p>
            </div>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statIcon}>⭐</span>
            <div>
              <p className={styles.statValue}>{stats.vipCount}</p>
              <p className={styles.statLabel}>VIP Members</p>
            </div>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statIcon}>⚠️</span>
            <div>
              <p className={styles.statValue}>{stats.highRiskCount}</p>
              <p className={styles.statLabel}>High No-Show Risk</p>
            </div>
          </div>
          <div className={styles.statCard}>
            <span className={styles.statIcon}>💎</span>
            <div>
              <p className={styles.statValue}>${stats.topSpenders[0]?.totalSpend.toFixed(0) || '0'}</p>
              <p className={styles.statLabel}>Top Spender LTV</p>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'customers' && (
        <div className={styles.mainContent}>
          {/* Filters */}
          <div className={styles.filtersBar}>
            <input
              className={styles.searchInput}
              placeholder="🔍 Search by name, email, phone..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            <button
              className={`${styles.filterBtn} ${filterVip ? styles.filterActive : ''}`}
              onClick={() => setFilterVip(!filterVip)}
            >
              ⭐ VIP Only
            </button>
          </div>

          {/* Customer Table */}
          <div className={styles.tableWrapper}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Status</th>
                  <th>Visits</th>
                  <th>Total Spend</th>
                  <th>Loyalty Pts</th>
                  <th>No-Show Rate</th>
                  <th>Last Visit</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.length === 0 ? (
                  <tr><td colSpan={8} className={styles.emptyRow}>No customers found. Complete reservations to build profiles.</td></tr>
                ) : filteredCustomers.map(c => (
                  <tr key={c.id} className={styles.tableRow}>
                    <td>
                      <div className={styles.customerCell}>
                        <div className={styles.avatar}>{c.name.charAt(0).toUpperCase()}</div>
                        <div>
                          <p className={styles.custName}>{c.name}</p>
                          <p className={styles.custEmail}>{c.email || c.phone || '—'}</p>
                        </div>
                      </div>
                    </td>
                    <td>
                      <div className={styles.statusBadges}>
                        {c.isVip && <span className={styles.vipBadge}>⭐ VIP</span>}
                        {c.tags && JSON.parse(c.tags).slice(0, 2).map((t: string) => (
                          <span key={t} className={styles.tag}>{t}</span>
                        ))}
                      </div>
                    </td>
                    <td className={styles.numCell}>{c.stats.completedVisits} / {c.stats.totalReservations}</td>
                    <td className={styles.numCell}>${c.totalSpend.toFixed(0)}</td>
                    <td className={styles.numCell}><span className={styles.points}>{c.loyaltyPoints} pts</span></td>
                    <td>
                      <span className={styles.riskRate} style={{ color: getRiskColor(c.stats.noShowRate) }}>
                        {c.stats.noShowRate}%
                      </span>
                    </td>
                    <td className={styles.dateCell}>
                      {c.lastVisitDate ? new Date(c.lastVisitDate).toLocaleDateString() : '—'}
                    </td>
                    <td>
                      <button className={styles.viewBtn} onClick={() => openCustomer(c)}>View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'sentiment' && sentimentDash && (
        <div className={styles.sentimentDash}>
          {/* Sentiment Summary */}
          <div className={styles.sentimentGrid}>
            <div className={styles.sentCard} style={{ borderColor: '#22c55e' }}>
              <p className={styles.sentNum} style={{ color: '#22c55e' }}>{sentimentDash.positivePercent}%</p>
              <p className={styles.sentLabel}>Positive Reviews</p>
              <p className={styles.sentCount}>{sentimentDash.positive} reviews</p>
            </div>
            <div className={styles.sentCard} style={{ borderColor: '#f59e0b' }}>
              <p className={styles.sentNum} style={{ color: '#f59e0b' }}>{sentimentDash.total > 0 ? Math.round((sentimentDash.neutral / sentimentDash.total) * 100) : 0}%</p>
              <p className={styles.sentLabel}>Neutral Reviews</p>
              <p className={styles.sentCount}>{sentimentDash.neutral} reviews</p>
            </div>
            <div className={styles.sentCard} style={{ borderColor: '#ef4444' }}>
              <p className={styles.sentNum} style={{ color: '#ef4444' }}>{sentimentDash.total > 0 ? Math.round((sentimentDash.negative / sentimentDash.total) * 100) : 0}%</p>
              <p className={styles.sentLabel}>Negative Reviews</p>
              <p className={styles.sentCount}>{sentimentDash.negative} reviews</p>
            </div>
            <div className={styles.sentCard} style={{ borderColor: '#e8a045' }}>
              <p className={styles.sentNum} style={{ color: '#e8a045' }}>{sentimentDash.avgRating || '—'}</p>
              <p className={styles.sentLabel}>Average Rating</p>
              <p className={styles.sentCount}>{'★'.repeat(Math.round(sentimentDash.avgRating || 0))}</p>
            </div>
          </div>

          {/* Top Issues */}
          {sentimentDash.topIssues?.length > 0 && (
            <div className={styles.issuesPanel}>
              <h3 className={styles.panelTitle}>⚠️ Recurring Issues Detected</h3>
              <div className={styles.issuesList}>
                {sentimentDash.topIssues.map((issue: any) => (
                  <div key={issue.issue} className={styles.issueItem}>
                    <span className={styles.issueName}>{issue.issue}</span>
                    <div className={styles.issueBar}>
                      <div className={styles.issueBarFill} style={{ width: `${Math.min(100, issue.count * 20)}%` }} />
                    </div>
                    <span className={styles.issueCount}>{issue.count}×</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Reviews */}
          <div className={styles.reviewsPanel}>
            <h3 className={styles.panelTitle}>💬 Recent Reviews</h3>
            {sentimentDash.recentReviews?.length === 0 ? (
              <p className={styles.emptyText}>No reviews yet. Submit feedback via the booking page.</p>
            ) : (
              <div className={styles.reviewsList}>
                {sentimentDash.recentReviews?.map((r: any) => (
                  <div key={r.id} className={styles.reviewCard}>
                    <div className={styles.reviewHeader}>
                      <span className={styles.reviewName}>{r.guestName || 'Anonymous'}</span>
                      <span className={styles.reviewRating}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
                      <span className={styles.sentimentTag} style={{ color: getSentimentColor(r.sentimentScore || 'Neutral') }}>
                        {r.sentimentScore || 'Unanalyzed'}
                      </span>
                    </div>
                    <p className={styles.reviewText}>{r.reviewText || '(No text)'}</p>
                    <p className={styles.reviewDate}>{new Date(r.createdAt).toLocaleDateString()}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Customer Detail Modal */}
      {selectedCustomer && (
        <div className={styles.modalOverlay} onClick={() => setSelectedCustomer(null)}>
          <div className={styles.modal} onClick={e => e.stopPropagation()}>
            <button className={styles.modalClose} onClick={() => setSelectedCustomer(null)}>×</button>

            <div className={styles.modalHeader}>
              <div className={styles.modalAvatar}>{selectedCustomer.name.charAt(0)}</div>
              <div>
                <h2 className={styles.modalName}>{selectedCustomer.name}</h2>
                <p className={styles.modalEmail}>{selectedCustomer.email || selectedCustomer.phone || '—'}</p>
                <div className={styles.modalBadges}>
                  {selectedCustomer.isVip && <span className={styles.vipBadge}>⭐ VIP Member</span>}
                  {selectedCustomer.user && <span className={styles.roleBadge}>{selectedCustomer.user.role}</span>}
                </div>
              </div>
            </div>

            <div className={styles.modalStats}>
              <div className={styles.modalStat}>
                <p className={styles.modalStatVal}>{selectedCustomer.stats.completedVisits}</p>
                <p className={styles.modalStatLabel}>Visits</p>
              </div>
              <div className={styles.modalStat}>
                <p className={styles.modalStatVal}>${selectedCustomer.totalSpend.toFixed(0)}</p>
                <p className={styles.modalStatLabel}>Total Spend</p>
              </div>
              <div className={styles.modalStat}>
                <p className={styles.modalStatVal}>{selectedCustomer.loyaltyPoints}</p>
                <p className={styles.modalStatLabel}>Loyalty Pts</p>
              </div>
              <div className={styles.modalStat}>
                <p className={styles.modalStatVal} style={{ color: getRiskColor(selectedCustomer.stats.noShowRate) }}>
                  {selectedCustomer.stats.noShowRate}%
                </p>
                <p className={styles.modalStatLabel}>No-Show Rate</p>
              </div>
            </div>

            {!editMode ? (
              <>
                <div className={styles.modalSection}>
                  <label className={styles.sectionLabel}>Tags</label>
                  <div className={styles.tagsDisplay}>
                    {editData.tags.length > 0 ? editData.tags.map(t => <span key={t} className={styles.tag}>{t}</span>) : <span className={styles.emptyText}>No tags</span>}
                  </div>
                </div>
                {editData.notes && (
                  <div className={styles.modalSection}>
                    <label className={styles.sectionLabel}>Staff Notes</label>
                    <p className={styles.notesText}>{editData.notes}</p>
                  </div>
                )}

                <div className={styles.modalActions}>
                  <button className={styles.editBtn} onClick={() => setEditMode(true)}>✏️ Edit Profile</button>
                  <div className={styles.pointsForm}>
                    <input
                      type="number" min="1"
                      className={styles.pointsInput}
                      placeholder="Points to award"
                      value={awardPoints}
                      onChange={e => setAwardPoints(e.target.value)}
                    />
                    <button className={styles.awardBtn} onClick={doAwardPoints}>🎁 Award Points</button>
                  </div>
                </div>
              </>
            ) : (
              <div className={styles.editForm}>
                <label className={styles.fieldLabel}>
                  <input type="checkbox" checked={editData.isVip} onChange={e => setEditData(d => ({ ...d, isVip: e.target.checked }))} />
                  &nbsp;Mark as VIP
                </label>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel}>Tags</label>
                  <div className={styles.tagOptions}>
                    {TAG_OPTIONS.map(t => (
                      <button
                        key={t}
                        className={`${styles.tagOption} ${editData.tags.includes(t) ? styles.tagSelected : ''}`}
                        onClick={() => setEditData(d => ({
                          ...d,
                          tags: d.tags.includes(t) ? d.tags.filter(x => x !== t) : [...d.tags, t]
                        }))}
                      >{t}</button>
                    ))}
                  </div>
                </div>

                <div className={styles.fieldGroup}>
                  <label className={styles.fieldLabel}>Staff Notes</label>
                  <textarea
                    className={styles.notesArea}
                    rows={3}
                    value={editData.notes}
                    onChange={e => setEditData(d => ({ ...d, notes: e.target.value }))}
                    placeholder="Private notes visible only to staff..."
                  />
                </div>

                <div className={styles.editActions}>
                  <button className={styles.saveBtn} onClick={saveCustomer} disabled={saving}>
                    {saving ? 'Saving...' : '✓ Save Changes'}
                  </button>
                  <button className={styles.cancelBtn} onClick={() => setEditMode(false)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { restaurantAPI, waitlistAPI } from '@/utils/api';
import { getSocket } from '@/utils/socket';
import styles from './page.module.css';

interface Table {
  id: string;
  name: string;
  capacity: number;
  section: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'DIRTY';
}

interface Reservation {
  id: string;
  guestName: string | null;
  guestPhone: string | null;
  guestEmail: string | null;
  partySize: number;
  reservationTime: string;
  status: string;
  riskScore: string;
  tableId: string | null;
  specialRequests: string | null;
  table: { name: string; section: string } | null;
}

interface WaitlistEntry {
  id: string;
  guestName: string;
  guestPhone: string;
  partySize: number;
  estimatedWaitMinutes: number;
  createdAt: string;
}

interface Stats {
  totalTables: number;
  occupiedTables: number;
  occupancyRate: number;
  todayReservations: number;
  waitlistCount: number;
}

const STATUS_CYCLE: Record<string, string> = {
  AVAILABLE: 'OCCUPIED',
  OCCUPIED: 'DIRTY',
  DIRTY: 'AVAILABLE',
  RESERVED: 'OCCUPIED',
};

export default function DashboardPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [branches, setBranches] = useState<any[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [tables, setTables] = useState<Table[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  // Modal states
  const [showWalkinModal, setShowWalkinModal] = useState(false);
  const [showWaitlistModal, setShowWaitlistModal] = useState(false);
  const [showModifyModal, setShowModifyModal] = useState(false);
  const [selectedResv, setSelectedResv] = useState<Reservation | null>(null);

  const [modalMsg, setModalMsg] = useState('');
  const [modalError, setModalError] = useState('');

  const [walkinForm, setWalkinForm] = useState({ guestName: '', guestPhone: '', partySize: '2' });
  const [waitlistForm, setWaitlistForm] = useState({ guestName: '', guestPhone: '', partySize: '2' });
  const [modifyForm, setModifyForm] = useState({
    reservationTime: '',
    partySize: '2',
    specialRequests: '',
    status: '',
    tableId: '',
  });

  // Phase 4 - Analytics states
  const [activeTab, setActiveTab] = useState<'seating' | 'analytics'>('seating');
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [nudgeLoading, setNudgeLoading] = useState<string | null>(null);
  const [nudgedResvs, setNudgedResvs] = useState<Record<string, boolean>>({});

  const loadAnalyticsData = useCallback(() => {
    if (!selectedBranch) return;
    setAnalyticsLoading(true);
    restaurantAPI.getPredictiveAnalytics(selectedBranch)
      .then((data) => {
        setAnalyticsData(data);
      })
      .catch(console.error)
      .finally(() => setAnalyticsLoading(false));
  }, [selectedBranch]);

  useEffect(() => {
    if (activeTab === 'analytics') {
      loadAnalyticsData();
    }
  }, [activeTab, loadAnalyticsData]);

  const handleSendNudge = async (resvId: string) => {
    setNudgeLoading(resvId);
    try {
      // Simulate sending SMS nudge to customer
      await new Promise((resolve) => setTimeout(resolve, 800));
      setNudgedResvs(prev => ({ ...prev, [resvId]: true }));
    } catch (err) {
      console.error(err);
    } finally {
      setNudgeLoading(null);
    }
  };

  const handleDownloadReport = async () => {
    try {
      await restaurantAPI.downloadDailyReport(selectedBranch);
    } catch (err: any) {
      alert(err.message || 'Failed to download report');
    }
  };

  // Auth guard
  useEffect(() => {
    const storedUser = localStorage.getItem('ros_user');
    const token = localStorage.getItem('ros_token');
    if (!token || !storedUser) {
      router.push('/login');
      return;
    }
    const parsedUser = JSON.parse(storedUser);
    if (parsedUser.role === 'CUSTOMER') {
      router.push('/');
      return;
    }
    setUser(parsedUser);
  }, [router]);

  // Load branches
  useEffect(() => {
    if (!user) return;
    restaurantAPI.getBranches().then((data) => {
      setBranches(data.branches || []);
      if (data.branches?.length > 0) setSelectedBranch(data.branches[0].id);
    }).catch(console.error);
  }, [user]);

  // Load branch data
  const loadBranchData = useCallback(() => {
    if (!selectedBranch) return;
    setLoading(true);
    Promise.all([
      restaurantAPI.getTables(selectedBranch),
      restaurantAPI.getTodayReservations(selectedBranch),
      restaurantAPI.getStats(selectedBranch),
      waitlistAPI.getWaitlist(selectedBranch),
    ])
      .then(([tablesData, resvData, statsData, waitlistData]) => {
        setTables(tablesData.tables || []);
        setReservations(resvData.reservations || []);
        setStats(statsData.stats || null);
        setWaitlist(waitlistData.waitlist || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedBranch]);

  useEffect(() => {
    loadBranchData();
    const interval = setInterval(loadBranchData, 45000); // Back-up polling, relaxed to 45s since we use Socket.io
    return () => clearInterval(interval);
  }, [loadBranchData]);

  // Real-time Socket.io client integration
  useEffect(() => {
    if (!selectedBranch) return;

    const socket = getSocket();
    socket.connect();

    socket.emit('join_branch', selectedBranch);

    socket.on('table_update', (data: { tableId: string; status: Table['status'] }) => {
      setTables((prev) =>
        prev.map((t) => (t.id === data.tableId ? { ...t, status: data.status } : t))
      );
      // Reload stats since occupancy rate changes
      restaurantAPI.getStats(selectedBranch).then((d) => setStats(d.stats)).catch(console.error);
    });

    socket.on('waitlist_update', () => {
      waitlistAPI.getWaitlist(selectedBranch).then((d) => setWaitlist(d.waitlist || [])).catch(console.error);
      restaurantAPI.getStats(selectedBranch).then((d) => setStats(d.stats)).catch(console.error);
    });

    socket.on('reservation_update', () => {
      restaurantAPI.getTodayReservations(selectedBranch).then((d) => setReservations(d.reservations || [])).catch(console.error);
      restaurantAPI.getStats(selectedBranch).then((d) => setStats(d.stats)).catch(console.error);
    });

    return () => {
      socket.off('table_update');
      socket.off('waitlist_update');
      socket.off('reservation_update');
      socket.disconnect();
    };
  }, [selectedBranch]);

  const handleTableClick = async (table: Table) => {
    const nextStatus = STATUS_CYCLE[table.status] || 'AVAILABLE';
    try {
      await restaurantAPI.updateTableStatus(table.id, nextStatus);
      setTables((prev) =>
        prev.map((t) => (t.id === table.id ? { ...t, status: nextStatus as Table['status'] } : t))
      );
      restaurantAPI.getStats(selectedBranch).then((d) => setStats(d.stats));
    } catch (err) {
      console.error('Failed to update table status:', err);
    }
  };

  const handleOpenModifyModal = (resv: Reservation) => {
    setSelectedResv(resv);
    
    // Format the time as YYYY-MM-DDTHH:MM for datetime-local input
    const date = new Date(resv.reservationTime);
    const tzOffset = date.getTimezoneOffset() * 60000;
    const localISOTime = new Date(date.getTime() - tzOffset).toISOString().slice(0, 16);

    setModifyForm({
      reservationTime: localISOTime,
      partySize: String(resv.partySize),
      specialRequests: resv.specialRequests || '',
      status: resv.status,
      tableId: resv.tableId || '',
    });
    setModalMsg('');
    setModalError('');
    setShowModifyModal(true);
  };

  const handleModifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResv) return;
    setModalMsg('');
    setModalError('');
    try {
      await restaurantAPI.modifyReservation(selectedResv.id, {
        reservationTime: new Date(modifyForm.reservationTime).toISOString(),
        partySize: Number(modifyForm.partySize),
        specialRequests: modifyForm.specialRequests,
        status: modifyForm.status,
        tableId: modifyForm.tableId || null,
      });
      setModalMsg('Reservation updated successfully!');
      loadBranchData();
      setTimeout(() => {
        setShowModifyModal(false);
        setModalMsg('');
      }, 1500);
    } catch (err: any) {
      setModalError(err.message || 'Failed to modify reservation');
    }
  };

  const handleWalkIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalMsg('');
    setModalError('');
    try {
      const data = await restaurantAPI.walkIn(selectedBranch, walkinForm);
      setModalMsg(data.message || 'Walk-in seated successfully!');
      setWalkinForm({ guestName: '', guestPhone: '', partySize: '2' });
      loadBranchData();
      setTimeout(() => {
        setShowWalkinModal(false);
        setModalMsg('');
      }, 2000);
    } catch (err: any) {
      setModalError(err.message || 'No tables available');
    }
  };

  const handleAddWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalMsg('');
    setModalError('');
    try {
      await waitlistAPI.addToWaitlist(selectedBranch, waitlistForm);
      setModalMsg('Added to waitlist!');
      setWaitlistForm({ guestName: '', guestPhone: '', partySize: '2' });
      loadBranchData();
      setTimeout(() => {
        setShowWaitlistModal(false);
        setModalMsg('');
      }, 1500);
    } catch (err: any) {
      setModalError(err.message || 'Failed to add to waitlist');
    }
  };

  const handleSeatWaitlist = async (entryId: string) => {
    try {
      await waitlistAPI.seatFromWaitlist(entryId);
      loadBranchData();
    } catch (err: any) {
      alert(err.message || 'No tables available to seat this guest');
    }
  };

  const handleRemoveWaitlist = async (entryId: string) => {
    try {
      await waitlistAPI.removeFromWaitlist(entryId);
      loadBranchData();
    } catch (err) {
      console.error('Failed to remove from waitlist:', err);
    }
  };

  const formatTime = (isoStr: string) =>
    new Date(isoStr).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const getBranchName = () =>
    branches.find((b) => b.id === selectedBranch)?.name || 'Loading...';

  if (!user) return null;

  return (
    <div className={styles.container}>
      {/* Header */}
      <div className={styles.header}>
        <p className={styles.greeting}>Restaurant Dashboard</p>
        <h1 className={styles.title}>
          Welcome back, <span className="text-gradient-gold">{user?.name}</span>
        </h1>
        {branches.length > 1 && (
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            style={{
              marginTop: '16px',
              background: 'var(--bg-secondary)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border-color)',
              padding: '8px 14px',
              borderRadius: '8px',
              fontFamily: 'var(--font-sans)',
            }}
          >
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        )}
        <div style={{ marginTop: '16px', display: 'flex', gap: '12px' }}>
          <Link href="/crm" style={{
            background: 'rgba(232,160,69,0.1)', border: '1px solid rgba(232,160,69,0.3)', color: '#e8a045', 
            padding: '8px 16px', borderRadius: '8px', textDecoration: 'none', fontWeight: 600, fontSize: '14px'
          }}>👥 CRM & Loyalty</Link>
          <Link href="/marketing" style={{
            background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', color: '#22c55e', 
            padding: '8px 16px', borderRadius: '8px', textDecoration: 'none', fontWeight: 600, fontSize: '14px'
          }}>📣 Marketing Hub</Link>
          <Link href="/my-reservations" style={{
            background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#ccc', 
            padding: '8px 16px', borderRadius: '8px', textDecoration: 'none', fontWeight: 500, fontSize: '14px'
          }}>📅 My Bookings</Link>
        </div>
      </div>

      {/* KPI Stats */}
      <div className={styles.statsGrid}>
        <div className={`${styles.statCard} glass-card`}>
          <span className={styles.statIcon}>📅</span>
          <span className={styles.statLabel}>Today&apos;s Bookings</span>
          <span className={styles.statValue}>{stats?.todayReservations ?? '—'}</span>
        </div>
        <div className={`${styles.statCard} glass-card`}>
          <span className={styles.statIcon}>🪑</span>
          <span className={styles.statLabel}>Occupancy Rate</span>
          <span className={styles.statValue}>{stats ? `${stats.occupancyRate}%` : '—'}</span>
          <span className={styles.statDelta}>
            {stats?.occupiedTables ?? 0} / {stats?.totalTables ?? 0} tables
          </span>
        </div>
        <div className={`${styles.statCard} glass-card`}>
          <span className={styles.statIcon}>📋</span>
          <span className={styles.statLabel}>Waitlist</span>
          <span className={styles.statValue}>{stats?.waitlistCount ?? '0'}</span>
        </div>
        <div className={`${styles.statCard} glass-card`}>
          <span className={styles.statIcon}>🍽️</span>
          <span className={styles.statLabel}>Total Tables</span>
          <span className={styles.statValue}>{stats?.totalTables ?? '—'}</span>
          <span className={styles.statDelta}>{getBranchName()}</span>
        </div>
      </div>

      {/* Tab Selector */}
      <div className={styles.tabContainer}>
        <button
          className={`${styles.tabBtn} ${activeTab === 'seating' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('seating')}
        >
          🪑 Live Floor Plan & Seating
        </button>
        <button
          className={`${styles.tabBtn} ${activeTab === 'analytics' ? styles.activeTab : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          📊 AI Predictive Analytics & Staffing
        </button>
      </div>

      {/* Main Content */}
      {activeTab === 'seating' ? (
        <div className={styles.contentGrid}>
          {/* Table Layout */}
          <div className={`${styles.sectionCard} glass-card`}>
            <h2 className={styles.sectionTitle}>Live Table Floor Plan</h2>
            <p className={styles.sectionSubtitle}>
              Click a table to cycle: Available → Occupied → Dirty → Available
            </p>
            <div className={styles.legend}>
              <div className={styles.legendItem}>
                <div className={styles.legendDot} style={{ background: '#34d399' }}></div> Available
              </div>
              <div className={styles.legendItem}>
                <div className={styles.legendDot} style={{ background: '#f87171' }}></div> Occupied
              </div>
              <div className={styles.legendItem}>
                <div className={styles.legendDot} style={{ background: 'var(--accent-gold)' }}></div> Reserved
              </div>
              <div className={styles.legendItem}>
                <div className={styles.legendDot} style={{ background: 'var(--text-muted)' }}></div> Dirty
              </div>
            </div>
            {loading ? (
              <div className={styles.emptyState}>Loading floor plan...</div>
            ) : (
              <div className={styles.tableGrid}>
                {tables.map((table) => (
                  <div
                    key={table.id}
                    className={`${styles.tableItem} ${styles[table.status.toLowerCase()]}`}
                    onClick={() => handleTableClick(table)}
                    title={`Click to mark as ${STATUS_CYCLE[table.status]}`}
                  >
                    <div className={styles.tableName}>{table.name}</div>
                    <div className={styles.tableCapacity}>👥 {table.capacity} seats</div>
                    <div className={styles.tableSection}>{table.section}</div>
                    <span className={`${styles.tableStatusBadge} ${styles[table.status.toLowerCase()]}`}>
                      {table.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Sidebar */}
          <div className={styles.sidebarSection}>
            {/* Quick Actions */}
            <div className={`${styles.sectionCard} glass-card`}>
              <h2 className={styles.sectionTitle}>Quick Actions</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '12px' }}>
                <button className="btn-primary" onClick={() => setShowWalkinModal(true)}>
                  🚶 Walk-In Guest
                </button>
                <button className="btn-secondary" onClick={() => setShowWaitlistModal(true)}>
                  📋 Add to Waitlist
                </button>
                <a href="/book" className="btn-secondary" style={{ textAlign: 'center', textDecoration: 'none' }}>
                  + New Reservation
                </a>
                <button className="btn-secondary" onClick={loadBranchData}>
                  🔄 Refresh
                </button>
              </div>
            </div>

            {/* Today's Reservations */}
            <div className={`${styles.sectionCard} glass-card`}>
              <h2 className={styles.sectionTitle}>Today&apos;s Reservations</h2>
              <p className={styles.sectionSubtitle}>{reservations.length} bookings</p>
              <div className={styles.reservationList}>
                {reservations.length === 0 ? (
                  <div className={styles.emptyState}>No reservations for today.</div>
                ) : (
                  reservations.map((resv) => (
                    <div
                      key={resv.id}
                      className={`${styles.reservationItem} clickable-card`}
                      onClick={() => handleOpenModifyModal(resv)}
                      style={{ cursor: 'pointer', transition: 'var(--transition-fast)' }}
                      title="Click to manage reservation"
                    >
                      <div>
                        <div className={styles.resvName}>{resv.guestName || 'Guest'}</div>
                        <div className={styles.resvInfo}>
                          {formatTime(resv.reservationTime)} · {resv.partySize} guests
                          {resv.table && ` · ${resv.table.name}`}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span
                          className={`${styles.riskBadge} ${
                            styles[resv.riskScore?.toLowerCase() || 'low']
                          }`}
                        >
                          {resv.riskScore || 'Low'}
                        </span>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background:
                              resv.status === 'SEATED'
                                ? 'rgba(52, 211, 153, 0.15)'
                                : resv.status === 'CONFIRMED'
                                ? 'rgba(207, 168, 107, 0.15)'
                                : 'rgba(255, 255, 255, 0.08)',
                            color:
                              resv.status === 'SEATED'
                                ? '#34d399'
                                : resv.status === 'CONFIRMED'
                                ? 'var(--accent-gold)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          {resv.status}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Waitlist Panel */}
            <div className={`${styles.sectionCard} glass-card`}>
              <h2 className={styles.sectionTitle}>Waitlist</h2>
              <p className={styles.sectionSubtitle}>{waitlist.length} guests waiting</p>
              <div className={styles.reservationList}>
                {waitlist.length === 0 ? (
                  <div className={styles.emptyState}>No guests on waitlist.</div>
                ) : (
                  waitlist.map((entry) => (
                    <div key={entry.id} className={styles.waitlistItem}>
                      <div>
                        <div className={styles.waitName}>{entry.guestName}</div>
                        <div className={styles.waitInfo}>
                          👥 {entry.partySize} · ~{entry.estimatedWaitMinutes} min wait
                        </div>
                      </div>
                      <div className={styles.waitActions}>
                        <button className={styles.seatBtn} onClick={() => handleSeatWaitlist(entry.id)}>
                          Seat
                        </button>
                        <button className={styles.removeBtn} onClick={() => handleRemoveWaitlist(entry.id)}>
                          ✕
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* AI Predictive Analytics Tab */
        <div className={styles.analyticsContainer}>
          {analyticsLoading ? (
            <div className={styles.analyticsLoadingState}>
              <span className={styles.spinner}>🔄</span>
              <p>Aggregating booking trends & constructing predictive staff models...</p>
            </div>
          ) : !analyticsData ? (
            <div className={styles.emptyState}>No predictive models generated for this restaurant.</div>
          ) : (
            <div className={styles.analyticsLayout}>
              {/* Left Main Area: Occupancy Graph & Roster suggestions */}
              <div className={styles.analyticsMain}>
                {/* 7-Day Occupancy Line Graph */}
                <div className={`${styles.analyticsCard} glass-card`}>
                  <div className={styles.cardHeader}>
                    <div>
                      <h3 className={styles.analyticsCardTitle}>7-Day Occupancy Forecast</h3>
                      <p className={styles.analyticsCardSubtitle}>Predicted covers & seating load trends based on live reservations</p>
                    </div>
                    <button className="btn-primary" onClick={handleDownloadReport} style={{ padding: '8px 16px', fontSize: '0.85rem' }}>
                      📥 Export CSV Report
                    </button>
                  </div>

                  <div className={styles.chartContainer}>
                    <svg viewBox="0 0 700 240" className={styles.chartSvg}>
                      <defs>
                        <linearGradient id="chartGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="var(--accent-gold)" stopOpacity="0.3" />
                          <stop offset="100%" stopColor="var(--accent-gold)" stopOpacity="0.0" />
                        </linearGradient>
                        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                          <dropShadow dx="0" dy="4" stdDeviation="4" floodColor="var(--accent-gold)" floodOpacity="0.25" />
                        </filter>
                      </defs>

                      {/* Y-axis grid lines */}
                      {[0, 25, 50, 75, 100].map((val, idx) => {
                        const y = 20 + (100 - val) * 1.8;
                        return (
                          <g key={idx}>
                            <line x1="40" y1={y} x2="660" y2={y} stroke="rgba(255, 255, 255, 0.05)" strokeDasharray="4 4" />
                            <text x="15" y={y + 4} fill="var(--text-muted)" fontSize="10" textAnchor="middle">{val}%</text>
                          </g>
                        );
                      })}

                      {/* Curved area graph */}
                      {(() => {
                        const points = (analyticsData?.forecasts || []).map((f: any, i: number) => {
                          const x = 60 + i * 95;
                          const y = 20 + (100 - f.occupancyRate) * 1.8;
                          return { x, y };
                        });

                        if (points.length === 0) return null;

                        let pathD = `M ${points[0].x} ${points[0].y} `;
                        for (let i = 1; i < points.length; i++) {
                          pathD += `L ${points[i].x} ${points[i].y} `;
                        }
                        const areaD = `${pathD} L ${points[points.length - 1].x} 200 L ${points[0].x} 200 Z`;

                        return (
                          <>
                            <path d={areaD} fill="url(#chartGrad)" />
                            <path d={pathD} fill="none" stroke="var(--accent-gold)" strokeWidth="3" filter="url(#glow)" />
                            {points.map((p: any, idx: number) => (
                              <g key={idx}>
                                <circle cx={p.x} cy={p.y} r="5" fill="var(--bg-secondary)" stroke="var(--accent-gold)" strokeWidth="3" />
                                <text x={p.x} y={p.y - 12} fill="var(--text-primary)" fontSize="10" fontWeight="600" textAnchor="middle">
                                  {analyticsData.forecasts[idx].occupancyRate}%
                                </text>
                                <text x={p.x} y="220" fill="var(--text-secondary)" fontSize="10" textAnchor="middle">
                                  {analyticsData.forecasts[idx].dayName}
                                </text>
                              </g>
                            ))}
                          </>
                        );
                      })()}
                    </svg>
                  </div>
                </div>

                {/* Staff Roster Suggestions */}
                <div className={`${styles.analyticsCard} glass-card`}>
                  <h3 className={styles.analyticsCardTitle}>AI-Driven Staffing Roster Suggestions</h3>
                  <p className={styles.analyticsCardSubtitle}>Optimized staff count recommendations per shift to balance overheads with service speed</p>

                  <div className={styles.rosterGrid}>
                    {(analyticsData?.forecasts || []).map((f: any, idx: number) => (
                      <div key={idx} className={styles.rosterDayCard}>
                        <div className={styles.rosterDayHeader}>
                          <span className={styles.rosterDayName}>{f.dayName}</span>
                          <span className={styles.rosterCovers}>👥 {f.predictedCovers} covers</span>
                        </div>

                        <div className={styles.rosterShifts}>
                          {/* Lunch Shift */}
                          <div className={styles.rosterShift}>
                            <div className={styles.shiftTitle}>🌅 Lunch Shift</div>
                            <div className={styles.shiftDetails}>
                              <div className={styles.shiftRole}><span>Waiter/Servers</span> <strong>{f.staffing.lunch.servers}</strong></div>
                              <div className={styles.shiftRole}><span>Chefs/Kitchen</span> <strong>{f.staffing.lunch.kitchen}</strong></div>
                              <div className={styles.shiftRole}><span>Host/Reception</span> <strong>{f.staffing.lunch.hosts}</strong></div>
                            </div>
                            <div className={styles.shiftTotal}>Crew Recommendation: {f.staffing.lunch.total}</div>
                          </div>

                          {/* Dinner Shift */}
                          <div className={styles.rosterShift}>
                            <div className={styles.shiftTitle}>🌙 Dinner Shift</div>
                            <div className={styles.shiftDetails}>
                              <div className={styles.shiftRole}><span>Waiter/Servers</span> <strong>{f.staffing.dinner.servers}</strong></div>
                              <div className={styles.shiftRole}><span>Chefs/Kitchen</span> <strong>{f.staffing.dinner.kitchen}</strong></div>
                              <div className={styles.shiftRole}><span>Host/Reception</span> <strong>{f.staffing.dinner.hosts}</strong></div>
                            </div>
                            <div className={styles.shiftTotal}>Crew Recommendation: {f.staffing.dinner.total}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right Sidebar Area: KPI Insights & Alerts */}
              <div className={styles.analyticsSidebar}>
                {/* Aggregated KPI card */}
                <div className={`${styles.analyticsCard} glass-card`}>
                  <h3 className={styles.analyticsCardTitle}>Predictive Performance Summary</h3>
                  <div className={styles.insightsList}>
                    <div className={styles.insightItem}>
                      <span className={styles.insightLabel}>Expected Weekly Occupancy</span>
                      <strong className={styles.insightValue}>{analyticsData.summary.avgOccupancyRate}%</strong>
                    </div>
                    <div className={styles.insightItem}>
                      <span className={styles.insightLabel}>Total Forecasted Guests</span>
                      <strong className={styles.insightValue}>{analyticsData.summary.totalPredictedCovers}</strong>
                    </div>
                    <div className={styles.insightItem}>
                      <span className={styles.insightLabel}>Projected Weekly No-Shows</span>
                      <strong className={styles.insightValue} style={{ color: '#f87171' }}>{analyticsData.summary.expectedWeeklyNoShows} guests</strong>
                    </div>
                  </div>
                </div>

                {/* High Risk Reservations Alert center */}
                <div className={`${styles.analyticsCard} glass-card`}>
                  <h3 className={styles.analyticsCardTitle} style={{ color: '#f87171' }}>⚠️ High No-Show Risk Alerts</h3>
                  <p className={styles.analyticsCardSubtitle}>Reservations flagged with a high probability of missing their booking slot</p>

                  <div className={styles.alertList}>
                    {analyticsData.riskAlerts.length === 0 ? (
                      <div className={styles.emptyState}>No high-risk bookings flagged for today or tomorrow.</div>
                    ) : (
                      analyticsData.riskAlerts.map((alert: any) => (
                        <div key={alert.id} className={styles.alertCard}>
                          <div className={styles.alertHeader}>
                            <span className={styles.alertName}>{alert.guestName}</span>
                            <span className={`${styles.riskBadge} ${styles[alert.riskScore.toLowerCase()]}`}>
                              {alert.riskScore} ({Math.round(alert.noShowProbability * 100)}%)
                            </span>
                          </div>
                          
                          <div className={styles.alertMeta}>
                            📅 {new Date(alert.reservationTime).toLocaleDateString('en-US')} · ⏰ {new Date(alert.reservationTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })}
                            <br />
                            👥 Party size: {alert.partySize} {alert.table && `· ${alert.table.name}`}
                          </div>

                          <div className={styles.alertActions}>
                            {nudgedResvs[alert.id] ? (
                              <button className={styles.nudgeBtnSent} disabled>
                                ✓ SMS Nudge Dispatched
                              </button>
                            ) : (
                              <button
                                className={styles.nudgeBtn}
                                onClick={() => handleSendNudge(alert.id)}
                                disabled={nudgeLoading === alert.id}
                              >
                                {nudgeLoading === alert.id ? 'Dispatching...' : '⚡ Send SMS Nudge'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Walk-In Modal */}
      {showWalkinModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            setShowWalkinModal(false);
            setModalMsg('');
            setModalError('');
          }}
        >
          <div className={`${styles.modal} glass-card`} onClick={(e) => e.stopPropagation()}>
            <h3 className={`${styles.modalTitle} text-gradient-gold`}>🚶 Walk-In Guest</h3>
            {modalMsg && <div className={styles.successMsg}>{modalMsg}</div>}
            {modalError && <div className={styles.errorMsg}>{modalError}</div>}
            <form onSubmit={handleWalkIn}>
              <div className="form-group">
                <label className="form-label">Guest Name *</label>
                <input
                  type="text"
                  className="form-input"
                  value={walkinForm.guestName}
                  onChange={(e) => setWalkinForm({ ...walkinForm, guestName: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Phone</label>
                <input
                  type="tel"
                  className="form-input"
                  value={walkinForm.guestPhone}
                  onChange={(e) => setWalkinForm({ ...walkinForm, guestPhone: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Party Size *</label>
                <select
                  className="form-input"
                  value={walkinForm.partySize}
                  onChange={(e) => setWalkinForm({ ...walkinForm, partySize: e.target.value })}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.modalActions}>
                <button type="submit" className="btn-primary">
                  Seat Now
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowWalkinModal(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add to Waitlist Modal */}
      {showWaitlistModal && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            setShowWaitlistModal(false);
            setModalMsg('');
            setModalError('');
          }}
        >
          <div className={`${styles.modal} glass-card`} onClick={(e) => e.stopPropagation()}>
            <h3 className={`${styles.modalTitle} text-gradient-gold`}>📋 Add to Waitlist</h3>
            {modalMsg && <div className={styles.successMsg}>{modalMsg}</div>}
            {modalError && <div className={styles.errorMsg}>{modalError}</div>}
            <form onSubmit={handleAddWaitlist}>
              <div className="form-group">
                <label className="form-label">Guest Name *</label>
                <input
                  type="text"
                  className="form-input"
                  value={waitlistForm.guestName}
                  onChange={(e) => setWaitlistForm({ ...waitlistForm, guestName: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Phone *</label>
                <input
                  type="tel"
                  className="form-input"
                  value={waitlistForm.guestPhone}
                  onChange={(e) => setWaitlistForm({ ...waitlistForm, guestPhone: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Party Size *</label>
                <select
                  className="form-input"
                  value={waitlistForm.partySize}
                  onChange={(e) => setWaitlistForm({ ...waitlistForm, partySize: e.target.value })}
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div className={styles.modalActions}>
                <button type="submit" className="btn-primary">
                  Add to Waitlist
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowWaitlistModal(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modify / Manage Reservation Modal */}
      {showModifyModal && selectedResv && (
        <div
          className={styles.modalOverlay}
          onClick={() => {
            setShowModifyModal(false);
            setModalMsg('');
            setModalError('');
          }}
        >
          <div
            className={`${styles.modal} glass-card`}
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '520px' }}
          >
            <h3 className={`${styles.modalTitle} text-gradient-gold`}>🍽️ Manage Reservation</h3>
            {modalMsg && <div className={styles.successMsg}>{modalMsg}</div>}
            {modalError && <div className={styles.errorMsg}>{modalError}</div>}
            
            <div style={{ marginBottom: '20px', padding: '12px', background: 'rgba(255, 255, 255, 0.03)', borderRadius: '8px' }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '4px' }}>GUEST DETAILS</div>
              <div style={{ fontWeight: 600, fontSize: '1.05rem' }}>{selectedResv.guestName}</div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                📞 {selectedResv.guestPhone || 'No Phone'} {selectedResv.guestEmail && ` · ✉️ ${selectedResv.guestEmail}`}
              </div>
              <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                <span className={`${styles.riskBadge} ${styles[selectedResv.riskScore?.toLowerCase() || 'low']}`}>
                  No-Show Risk: {selectedResv.riskScore || 'Low'}
                </span>
              </div>
            </div>

            <form onSubmit={handleModifySubmit}>
              <div className={styles.formRow} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Date & Time *</label>
                  <input
                    type="datetime-local"
                    className="form-input"
                    value={modifyForm.reservationTime}
                    onChange={(e) => setModifyForm({ ...modifyForm, reservationTime: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Party Size *</label>
                  <select
                    className="form-input"
                    value={modifyForm.partySize}
                    onChange={(e) => setModifyForm({ ...modifyForm, partySize: e.target.value })}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => (
                      <option key={n} value={n}>
                        {n} Guests
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={styles.formRow} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <div className="form-group">
                  <label className="form-label">Assign Table</label>
                  <select
                    className="form-input"
                    value={modifyForm.tableId}
                    onChange={(e) => setModifyForm({ ...modifyForm, tableId: e.target.value })}
                  >
                    <option value="">Auto-assign best table</option>
                    {tables.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.capacity} seats, {t.section})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Status *</label>
                  <select
                    className="form-input"
                    value={modifyForm.status}
                    onChange={(e) => setModifyForm({ ...modifyForm, status: e.target.value })}
                  >
                    <option value="PENDING">Pending</option>
                    <option value="CONFIRMED">Confirmed</option>
                    <option value="SEATED">Seated (Active)</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="CANCELLED">Cancelled</option>
                    <option value="NO_SHOW">No Show</option>
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Special Requests / Notes</label>
                <textarea
                  className="form-input"
                  value={modifyForm.specialRequests}
                  onChange={(e) => setModifyForm({ ...modifyForm, specialRequests: e.target.value })}
                  rows={2}
                  placeholder="Seating preferences, allergies, celebrations..."
                  style={{ resize: 'none' }}
                />
              </div>

              <div className={styles.modalActions}>
                <button type="submit" className="btn-primary">
                  Save Changes
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowModifyModal(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

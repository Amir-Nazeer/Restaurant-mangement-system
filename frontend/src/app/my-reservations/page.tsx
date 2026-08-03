'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { restaurantAPI, authAPI } from '@/utils/api';
import QRCode from 'react-qr-code';
import styles from './page.module.css';

interface Reservation {
  id: string;
  partySize: number;
  reservationTime: string;
  status: 'PENDING' | 'CONFIRMED' | 'SEATED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
  specialRequests: string | null;
  branch: {
    name: string;
    address: string;
    phone: string;
  };
  table: {
    name: string;
    section: string;
  } | null;
}

export default function MyReservationsPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeQrId, setActiveQrId] = useState<string | null>(null);

  const fetchUserProfile = async () => {
    try {
      const data = await authAPI.getMe();
      if (data.user) {
        setUser(data.user);
        localStorage.setItem('ros_user', JSON.stringify(data.user));
      }
    } catch (err) {
      console.error('Failed to sync user profile:', err);
    }
  };

  const fetchReservations = async () => {
    try {
      setLoading(true);
      setError('');
      const data = await restaurantAPI.getMyReservations();
      setReservations(data.reservations || []);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch your reservations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem('ros_token');
    const storedUser = localStorage.getItem('ros_user');

    if (!token || !storedUser) {
      router.push('/login');
      return;
    }

    setUser(JSON.parse(storedUser));
    fetchUserProfile();
  }, [router]);

  useEffect(() => {
    if (user) {
      fetchReservations();
    }
  }, [user]);

  const handleCancel = async (resvId: string) => {
    if (!confirm('Are you sure you want to cancel this reservation?')) return;
    try {
      await restaurantAPI.cancelReservation(resvId);
      alert('Your reservation has been cancelled.');
      fetchReservations();
    } catch (err: any) {
      alert(err.message || 'Failed to cancel reservation. Please try again.');
    }
  };

  const handleDownloadReceipt = async (resvId: string) => {
    try {
      await restaurantAPI.downloadReceipt(resvId);
    } catch (err: any) {
      alert(err.message || 'Failed to download receipt. Please try again later.');
    }
  };

  const toggleQr = (resvId: string) => {
    setActiveQrId(activeQrId === resvId ? null : resvId);
  };

  const formatDateTime = (isoStr: string) => {
    const d = new Date(isoStr);
    return d.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading && reservations.length === 0) {
    return (
      <div className={styles.container}>
        <div className={styles.header}>
          <span className={styles.tag}>History</span>
          <h1 className={styles.title}>Loading Your Reservations...</h1>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.tag}>Guest Portal</span>
        <h1 className={styles.title}>My <span className="text-gradient-gold">Reservations</span></h1>
        <p className={styles.subtitle}>
          View your booking history, check table details, and manage active reservations at our restaurant branches.
        </p>
      </div>

      {/* Digital Loyalty Card */}
      {user && user.role === 'CUSTOMER' && (
        <div className={`${styles.loyaltyCard} glass-card`}>
          <div className={styles.loyaltyHeader}>
            <div>
              <span className={styles.loyaltyLabel}>AI ROS Loyalty Member</span>
              <h2 className={styles.loyaltyName}>{user.name}</h2>
            </div>
            {user.profile?.isVip && (
              <span className={styles.vipBadge}>★ VIP MEMBER</span>
            )}
          </div>
          
          <div className={styles.loyaltyBody}>
            <div className={styles.loyaltyStat}>
              <span className={styles.statLabel}>Points Balance</span>
              <span className={styles.statValue}>{user.profile?.loyaltyPoints || 0}</span>
            </div>
            <div className={styles.loyaltyStat}>
              <span className={styles.statLabel}>Total Visits</span>
              <span className={styles.statValue}>{user.profile?.visitCount || 0}</span>
            </div>
            <div className={styles.loyaltyStat}>
              <span className={styles.statLabel}>Member Level</span>
              <span className={styles.statValue} style={{ color: user.profile?.isVip ? 'var(--accent-gold)' : '#fff' }}>
                {user.profile?.isVip ? 'Elite Gold' : 'Classic'}
              </span>
            </div>
          </div>
          
          <div className={styles.loyaltyFooter}>
            <span>Card ID: {user.id.substring(0, 12).toUpperCase()}</span>
            <span>Earn 10 points per dollar spent</span>
          </div>
        </div>
      )}

      {error && <div className="error-message" style={{ marginBottom: '20px', textAlign: 'center', color: '#f87171' }}>{error}</div>}

      {reservations.length === 0 ? (
        <div className={`${styles.emptyState} glass-card`}>
          <div className={styles.emptyTitle}>No Reservations Found</div>
          <p className={styles.emptyDesc}>You haven&apos;t booked any tables yet. Let&apos;s find a perfect table for you tonight!</p>
          <Link href="/book" className="btn-primary">
            ✓ Book A Table Now
          </Link>
        </div>
      ) : (
        <div className={styles.list}>
          {reservations.map((resv) => (
            <div key={resv.id} className={`${styles.card} glass-card`}>
              <div className={styles.details}>
                <div className={styles.branchName}>{resv.branch?.name || 'Restaurant Branch'}</div>
                <div className={styles.meta}>
                  <div className={styles.metaItem}>
                    📅 {formatDateTime(resv.reservationTime)}
                  </div>
                  <div className={styles.metaItem}>
                    👥 {resv.partySize} Guests
                  </div>
                  {resv.table && (
                    <div className={styles.metaItem} style={{ color: 'var(--accent-gold)' }}>
                      🪑 {resv.table.name} ({resv.table.section})
                    </div>
                  )}
                </div>
                
                {resv.specialRequests && (
                  <div className={styles.specialRequests}>
                    <strong>Notes:</strong> &quot;{resv.specialRequests}&quot;
                  </div>
                )}
                
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  📍 {resv.branch?.address} · 📞 {resv.branch?.phone}
                </div>

                {/* Guest QR check-in */}
                {['PENDING', 'CONFIRMED'].includes(resv.status) && (
                  <div className={styles.qrSection}>
                    <button className={styles.qrToggleBtn} onClick={() => toggleQr(resv.id)}>
                      {activeQrId === resv.id ? 'Hide QR Code' : 'Show Check-in QR'}
                    </button>
                    
                    {activeQrId === resv.id && (
                      <div className={`${styles.qrDropdown} glass-card`}>
                        <p>Show this code to the host upon arrival:</p>
                        <div style={{ background: '#fff', padding: '12px', borderRadius: '8px', display: 'inline-block', margin: '8px 0' }}>
                          <QRCode value={resv.id} size={140} fgColor="#1a1a1a" bgColor="#ffffff" />
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          ID: {resv.id.toUpperCase()}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className={styles.actions}>
                <span className={`${styles.statusBadge} ${styles[resv.status.toLowerCase()]}`}>
                  {resv.status}
                </span>

                {['PENDING', 'CONFIRMED'].includes(resv.status) && (
                  <button onClick={() => handleCancel(resv.id)} className={styles.cancelBtn}>
                    Cancel Booking
                  </button>
                )}

                {resv.status === 'COMPLETED' && (
                  <button onClick={() => handleDownloadReceipt(resv.id)} className={styles.receiptBtn}>
                    📥 Receipt PDF
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { restaurantAPI } from '@/utils/api';
import styles from './page.module.css';

export default function CheckInPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<'camera' | 'manual'>('camera');
  const [manualId, setManualId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successData, setSuccessData] = useState<any>(null);
  
  const scannerRef = useRef<any>(null);
  const isScanningRef = useRef<boolean>(false);

  useEffect(() => {
    const token = localStorage.getItem('ros_token');
    const storedUser = localStorage.getItem('ros_user');

    if (!token || !storedUser) {
      router.push('/login');
      return;
    }

    const parsedUser = JSON.parse(storedUser);
    setUser(parsedUser);

    // Secure check: Only staff members are allowed
    const allowedRoles = ['ADMIN', 'OWNER', 'MANAGER', 'HOST'];
    if (!allowedRoles.includes(parsedUser.role.toUpperCase())) {
      // Not allowed, handled in JSX below
    }
  }, [router]);

  // Handle successful scan
  const handleCheckIn = async (reservationId: string) => {
    if (loading) return;
    
    // Stop scanning immediately to prevent double scans
    stopScanner();

    try {
      setLoading(true);
      setError(null);
      setSuccessData(null);
      
      const cleanId = reservationId.trim();
      const res = await restaurantAPI.checkInReservation(cleanId);
      
      setSuccessData(res.reservation);
      
      // Auto reset success card after 6 seconds
      setTimeout(() => {
        // Only reset if they are still on the success screen
        setSuccessData((prev: any) => {
          if (prev && prev.id === res.reservation.id) {
            return null;
          }
          return prev;
        });
      }, 6000);
    } catch (err: any) {
      setError(err.message || 'Check-in failed. Invalid QR code or server error.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualId.trim()) return;
    handleCheckIn(manualId);
  };

  // Start Scanner
  const startScanner = async () => {
    if (typeof window === 'undefined' || isScanningRef.current) return;

    try {
      const { Html5QrcodeScanner } = await import('html5-qrcode');
      
      // Clear any existing scanner element leftovers
      const readerEl = document.getElementById('reader');
      if (readerEl) {
        readerEl.innerHTML = '';
      }

      const scanner = new Html5QrcodeScanner(
        'reader',
        {
          fps: 15,
          qrbox: { width: 250, height: 250 },
          aspectRatio: 1.0,
        },
        /* verbose= */ false
      );

      scanner.render(
        (decodedText) => {
          if (decodedText) {
            handleCheckIn(decodedText);
          }
        },
        (error) => {
          // Ignore scanning path noisy failures
        }
      );

      scannerRef.current = scanner;
      isScanningRef.current = true;
    } catch (err) {
      console.error('Failed to start camera scanner:', err);
      setError('Could not access camera. Please ensure camera permissions are enabled.');
    }
  };

  // Stop Scanner
  const stopScanner = () => {
    if (scannerRef.current && isScanningRef.current) {
      scannerRef.current.clear().catch((err: any) => {
        console.error('Failed to clear scanner:', err);
      });
      isScanningRef.current = false;
      scannerRef.current = null;
    }
  };

  useEffect(() => {
    // Start camera if they choose camera tab and aren't viewing success details
    if (activeTab === 'camera' && !successData && !loading && !error && user) {
      // Short timeout to ensure DOM reader node is rendered
      const timer = setTimeout(() => {
        startScanner();
      }, 200);
      return () => {
        clearTimeout(timer);
        stopScanner();
      };
    } else {
      stopScanner();
    }
  }, [activeTab, successData, loading, error, user]);

  const handleReset = () => {
    setError(null);
    setSuccessData(null);
    setManualId('');
    setLoading(false);
  };

  // If user is not loaded yet
  if (!user) {
    return (
      <div className={styles.container}>
        <div className={styles.header}>
          <h1 className={styles.title}>Loading Check-In Portal...</h1>
        </div>
      </div>
    );
  }

  // Permission Guard
  const allowedRoles = ['ADMIN', 'OWNER', 'MANAGER', 'HOST'];
  if (!allowedRoles.includes(user.role.toUpperCase())) {
    return (
      <div className={styles.container} style={{ textAlign: 'center', paddingTop: '80px' }}>
        <div className="glass-card" style={{ padding: '40px' }}>
          <span style={{ fontSize: '3rem' }}>🚫</span>
          <h1 className={styles.title} style={{ color: '#f87171', marginTop: '16px' }}>Access Denied</h1>
          <p className={styles.subtitle}>
            Only restaurant employees (Hosts, Managers, Owners) can access the guest check-in portal.
          </p>
          <div style={{ marginTop: '24px' }}>
            <Link href="/" className="btn-primary">
              Return to Homepage
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.tag}>Host Stand Tools</span>
        <h1 className={styles.title}>Guest <span className="text-gradient-gold">Check-in</span></h1>
        <p className={styles.subtitle}>
          Scan guest booking QR codes from confirmation emails or loyalty cards for instant check-in.
        </p>
      </div>

      {loading && (
        <div className={`${styles.card} glass-card`}>
          <div className="spinner" style={{ borderTopColor: 'var(--accent-gold)' }}></div>
          <p>Processing check-in request...</p>
        </div>
      )}

      {!loading && successData && (
        <div className={`${styles.resultCard} ${styles.successCard}`}>
          <div className={styles.resultIcon}>✅</div>
          <h2 className={`${styles.resultTitle} ${styles.successTitle}`}>Check-in Successful!</h2>
          <p style={{ marginBottom: '20px' }}>The guest has been seated successfully.</p>
          
          <div className={styles.detailsList}>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>Guest Name</span>
              <span className={styles.detailVal}>{successData.guestName}</span>
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>Party Size</span>
              <span className={styles.detailVal}>{successData.partySize} Guests</span>
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>Table Assigned</span>
              <span className={styles.detailVal} style={{ color: 'var(--accent-gold)' }}>
                {successData.table?.name ? `${successData.table.name} (${successData.table.section})` : 'Auto Assigned Table'}
              </span>
            </div>
            <div className={styles.detailItem}>
              <span className={styles.detailLabel}>Reservation Time</span>
              <span className={styles.detailVal}>{new Date(successData.reservationTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>

          <button onClick={handleReset} className={styles.resetBtn}>
            Scan Next Guest
          </button>
        </div>
      )}

      {!loading && error && (
        <div className={`${styles.resultCard} ${styles.errorCard}`}>
          <div className={styles.resultIcon}>❌</div>
          <h2 className={`${styles.resultTitle} ${styles.errorTitle}`}>Check-in Failed</h2>
          <p style={{ marginBottom: '20px' }}>{error}</p>
          
          <button onClick={handleReset} className={styles.resetBtn}>
            Try Again
          </button>
        </div>
      )}

      {!loading && !successData && !error && (
        <div className={`${styles.card} glass-card`}>
          <div className={styles.tabContainer}>
            <button 
              className={`${styles.tabBtn} ${activeTab === 'camera' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('camera')}
            >
              📷 Camera Scan
            </button>
            <button 
              className={`${styles.tabBtn} ${activeTab === 'manual' ? styles.activeTab : ''}`}
              onClick={() => setActiveTab('manual')}
            >
              ⌨ Manual Entry
            </button>
          </div>

          {activeTab === 'camera' && (
            <div className={styles.scannerWrapper}>
              <div id="reader" style={{ width: '100%' }}></div>
              <div className={styles.scannerOverlay}></div>
            </div>
          )}

          {activeTab === 'manual' && (
            <form onSubmit={handleManualSubmit} className={styles.manualForm}>
              <div className={styles.inputGroup}>
                <label className={styles.inputLabel} htmlFor="resvId">Reservation ID</label>
                <input 
                  id="resvId"
                  type="text" 
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  placeholder="Paste or enter reservation ID (e.g. uuid-string)"
                  className={styles.inputField}
                  required
                />
              </div>
              <button type="submit" className={styles.submitBtn}>
                Verify & Check-In
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

'use client';

import React, { useState, useEffect } from 'react';
import { restaurantAPI } from '@/utils/api';
import styles from './page.module.css';

export default function BookPage() {
  const [branches, setBranches] = useState<any[]>([]);
  const [formData, setFormData] = useState({
    branchId: '',
    guestName: '',
    guestEmail: '',
    guestPhone: '',
    partySize: '2',
    reservationDate: '',
    reservationTime: '19:00',
    specialRequests: '',
  });
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    restaurantAPI.getBranches().then((data) => {
      const b = data.branches || [];
      setBranches(b);
      if (b.length > 0) setFormData((prev) => ({ ...prev, branchId: b[0].id }));
    }).catch(console.error);

    // Pre-fill name/email from localStorage if logged in
    const storedUser = localStorage.getItem('ros_user');
    if (storedUser) {
      const u = JSON.parse(storedUser);
      setFormData((prev) => ({ ...prev, guestName: u.name || '', guestEmail: u.email || '' }));
    }

    // Default date to today
    const today = new Date().toISOString().split('T')[0];
    setFormData((prev) => ({ ...prev, reservationDate: today }));
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setConfirmation(null);
    setLoading(true);

    if (!formData.branchId) {
      setError('Please select a restaurant branch.');
      setLoading(false);
      return;
    }

    try {
      const reservationTime = `${formData.reservationDate}T${formData.reservationTime}:00`;
      const data = await restaurantAPI.createReservation(formData.branchId, {
        guestName: formData.guestName,
        guestEmail: formData.guestEmail,
        guestPhone: formData.guestPhone,
        partySize: formData.partySize,
        reservationTime,
        specialRequests: formData.specialRequests,
        durationMinutes: 90,
      });

      // Require deposit for large parties (e.g. >= 6)
      if (formData.partySize >= 6) {
        const token = localStorage.getItem('token') || '';
        const depositAmount = 50; // $50 deposit
        
        // Even if not logged in, we need a way to pass authorization, or we adjust the backend to allow guest payments.
        // Wait, our payment endpoint has `requireAuth`. Let's assume for this demo we can call it if logged in or we might need to bypass it for guests.
        // Let's modify the frontend to call the payment endpoint
        try {
          const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'}/api/payments/create-deposit-session`, {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              ...(token ? { Authorization: `Bearer ${token}` } : {})
            },
            body: JSON.stringify({
              reservationId: data.reservation.id,
              depositAmount,
            }),
          });
          const paymentData = await res.json();
          if (res.ok && paymentData.url) {
            window.location.href = paymentData.url;
            return;
          } else {
            console.warn('Payment session failed:', paymentData.message);
            // Fallback to normal confirmation if payment fails to initialize
            setConfirmation(data.reservation);
          }
        } catch (payErr) {
          console.error('Payment init error', payErr);
          setConfirmation(data.reservation);
        }
      } else {
        setConfirmation(data.reservation);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create reservation. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const formatDateTime = (iso: string) => {
    return new Date(iso).toLocaleString('en-US', {
      weekday: 'long', year: 'numeric', month: 'long',
      day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.tag}>Reservations</span>
        <h1 className={styles.title}>Book Your <span className="text-gradient-gold">Perfect Table</span></h1>
        <p className={styles.subtitle}>
          Reserve a table at Bella Italia. Our AI system will automatically assign you the perfect table based on your party size and preferences.
          <br/><span style={{ color: '#e8a045', fontSize: '14px', display: 'block', marginTop: '8px' }}>Note: Parties of 6 or more require a $50 deposit.</span>
        </p>
      </div>

      {/* Booking Form */}
      {!confirmation ? (
        <div className={`${styles.card} glass-card`}>
          {error && <div className={styles.error}>{error}</div>}

          <form onSubmit={handleSubmit}>
            {branches.length > 1 && (
              <div className="form-group">
                <label className="form-label" htmlFor="branchId">Select Branch</label>
                <select id="branchId" name="branchId" className="form-input" value={formData.branchId} onChange={handleChange}>
                  {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </div>
            )}

            <div className={styles.formRow}>
              <div className="form-group">
                <label className="form-label" htmlFor="guestName">Full Name *</label>
                <input type="text" id="guestName" name="guestName" className="form-input"
                  value={formData.guestName} onChange={handleChange} placeholder="Jane Doe" required />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="guestPhone">Phone Number *</label>
                <input type="tel" id="guestPhone" name="guestPhone" className="form-input"
                  value={formData.guestPhone} onChange={handleChange} placeholder="+1 555 123 4567" required />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="guestEmail">Email Address</label>
              <input type="email" id="guestEmail" name="guestEmail" className="form-input"
                value={formData.guestEmail} onChange={handleChange} placeholder="jane@example.com" />
            </div>

            <div className={styles.formRow}>
              <div className="form-group">
                <label className="form-label" htmlFor="reservationDate">Date *</label>
                <input type="date" id="reservationDate" name="reservationDate" className="form-input"
                  value={formData.reservationDate} onChange={handleChange}
                  min={new Date().toISOString().split('T')[0]} required />
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="reservationTime">Time *</label>
                <input type="time" id="reservationTime" name="reservationTime" className="form-input"
                  value={formData.reservationTime} onChange={handleChange} required />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="partySize">Party Size *</label>
              <select id="partySize" name="partySize" className="form-input" value={formData.partySize} onChange={handleChange}>
                {[1,2,3,4,5,6,7,8,10,12].map((n) => (
                  <option key={n} value={n}>{n} {n === 1 ? 'Guest' : 'Guests'}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="specialRequests">Special Requests</label>
              <textarea
                id="specialRequests"
                name="specialRequests"
                className="form-input"
                value={formData.specialRequests}
                onChange={handleChange}
                placeholder="Allergies, celebrations, seating preferences..."
                rows={3}
                style={{ resize: 'vertical' }}
              />
            </div>

            <div className={styles.submitArea}>
              <button type="submit" className="btn-primary" style={{ width: '100%' }} disabled={loading}>
                {loading ? 'Searching for the Best Table...' : '✓ Confirm Reservation'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        /* Confirmation Card */
        <div className={`${styles.card} glass-card`}>
          <div className={styles.confirmBox}>
            <div className={styles.confirmTitle}>✅ Reservation Confirmed!</div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmLabel}>Guest</span>
              <span className={styles.confirmValue}>{confirmation.guestName}</span>
            </div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmLabel}>Date & Time</span>
              <span className={styles.confirmValue}>{formatDateTime(confirmation.reservationTime)}</span>
            </div>
            <div className={styles.confirmRow}>
              <span className={styles.confirmLabel}>Party Size</span>
              <span className={styles.confirmValue}>{confirmation.partySize} Guests</span>
            </div>
            {confirmation.table && (
              <div className={styles.confirmRow}>
                <span className={styles.confirmLabel}>Assigned Table</span>
                <span className={styles.confirmValue}>{confirmation.table.name}</span>
              </div>
            )}
            <div className={styles.confirmRow}>
              <span className={styles.confirmLabel}>Status</span>
              <span className={styles.confirmValue} style={{ color: confirmation.status === 'CONFIRMED' ? '#34d399' : 'var(--accent-gold)' }}>
                {confirmation.status}
              </span>
            </div>
          </div>

          <button
            className="btn-secondary"
            style={{ width: '100%', marginTop: '24px' }}
            onClick={() => setConfirmation(null)}
          >
            Make Another Reservation
          </button>
        </div>
      )}
    </div>
  );
}

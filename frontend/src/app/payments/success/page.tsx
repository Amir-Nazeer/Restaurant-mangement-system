'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import styles from './payments.module.css';

export default function PaymentSuccessPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  
  const sessionId = searchParams.get('session_id');
  const reservationId = searchParams.get('reservation_id');

  useEffect(() => {
    // In a real app, we might verify the session here or just rely on the webhook.
    // For now, we just show success.
    if (sessionId && reservationId) {
      setLoading(false);
    } else {
      router.push('/');
    }
  }, [sessionId, reservationId, router]);

  if (loading) return <div className={styles.container}><div className={styles.loadingSpinner}></div></div>;

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.iconSuccess}>✓</div>
        <h1 className={styles.title}>Deposit Confirmed!</h1>
        <p className={styles.message}>
          Thank you. Your $50 deposit has been processed successfully.
          <br />Your reservation is now fully confirmed.
        </p>
        <div className={styles.details}>
          <p><strong>Reservation ID:</strong> {reservationId?.substring(0, 8)}...</p>
          <p><strong>Payment Session:</strong> {sessionId?.substring(0, 16)}...</p>
        </div>
        <div className={styles.actions}>
          <Link href="/my-reservations" className={styles.primaryBtn}>View My Reservations</Link>
          <Link href="/" className={styles.secondaryBtn}>Return Home</Link>
        </div>
      </div>
    </div>
  );
}

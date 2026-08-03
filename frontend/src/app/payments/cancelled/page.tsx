'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import styles from '../success/payments.module.css';

export default function PaymentCancelledPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  
  const reservationId = searchParams.get('reservation_id');

  useEffect(() => {
    if (reservationId) {
      setLoading(false);
    } else {
      router.push('/');
    }
  }, [reservationId, router]);

  if (loading) return <div className={styles.container}><div className={styles.loadingSpinner}></div></div>;

  return (
    <div className={styles.container}>
      <div className={styles.card}>
        <div className={styles.iconError}>✕</div>
        <h1 className={styles.title}>Payment Cancelled</h1>
        <p className={styles.message}>
          Your deposit payment was cancelled or failed.
          <br />Your reservation for parties of 6 or more requires a deposit to be confirmed.
        </p>
        <div className={styles.actions}>
          <Link href="/book" className={styles.primaryBtn}>Try Again</Link>
          <Link href="/" className={styles.secondaryBtn}>Return Home</Link>
        </div>
      </div>
    </div>
  );
}

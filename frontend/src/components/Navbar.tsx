'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import styles from './Navbar.module.css';

export default function Navbar() {
  const [user, setUser] = useState<any>(null);
  const router = useRouter();
  const { language, setLanguage, t } = useLanguage();

  useEffect(() => {
    const checkUser = () => {
      const storedToken = localStorage.getItem('ros_token');
      const storedUser = localStorage.getItem('ros_user');
      if (storedToken && storedUser) {
        try {
          setUser(JSON.parse(storedUser));
        } catch {
          setUser(null);
        }
      } else {
        setUser(null);
      }
    };

    checkUser();
    // Listen to custom authentication storage updates
    window.addEventListener('storage', checkUser);
    return () => window.removeEventListener('storage', checkUser);
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('ros_token');
    localStorage.removeItem('ros_user');
    setUser(null);
    router.push('/');
    router.refresh();
    // Trigger storage event for other components
    window.dispatchEvent(new Event('storage'));
  };

  return (
    <nav className={styles.navbar}>
      <Link href="/" className={`${styles.logo} text-gradient-gold`}>
        AI ROS <span className={styles.logoDot}></span>
      </Link>

      <ul className={styles.navLinks}>
        <li>
          <Link href="/" className={styles.navLink}>
            {t('nav.home')}
          </Link>
        </li>
        <li>
          <Link href="/book" className={styles.navLink}>
            {t('nav.book')}
          </Link>
        </li>
        {user && user.role !== 'CUSTOMER' && (
          <li>
            <Link href="/dashboard" className={styles.navLink}>
              {t('nav.dashboard')}
            </Link>
          </li>
        )}
        {user && user.role === 'CUSTOMER' && (
          <li>
            <Link href="/my-reservations" className={styles.navLink}>
              {t('nav.myReservations')}
            </Link>
          </li>
        )}
        {user && ['ADMIN', 'OWNER', 'MANAGER', 'HOST'].includes(user.role.toUpperCase()) && (
          <li>
            <Link href="/check-in" className={styles.navLink}>
              {t('nav.checkIn')}
            </Link>
          </li>
        )}
      </ul>

      <div className={styles.authButtons}>
        {user ? (
          <>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Hi, <strong>{user.name}</strong> ({user.role.toLowerCase()})
            </span>
            <button onClick={handleLogout} className={styles.logoutBtn}>
              {t('nav.logout')}
            </button>
          </>
        ) : (
          <>
            <Link href="/login" className={styles.loginBtn}>
              {t('nav.login')}
            </Link>
            <Link href="/register" className={styles.signupBtn}>
              Register
            </Link>
          </>
        )}

        <div className={styles.langSelectorWrapper}>
          <select 
            value={language} 
            onChange={(e) => setLanguage(e.target.value as any)}
            className={styles.langSelect}
          >
            <option value="en">🇬🇧 EN</option>
            <option value="es">🇪🇸 ES</option>
            <option value="fr">🇫🇷 FR</option>
          </select>
        </div>
      </div>
    </nav>
  );
}

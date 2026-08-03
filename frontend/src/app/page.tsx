'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/context/LanguageContext';
import styles from './page.module.css';

export default function Home() {
  const { t } = useLanguage();

  return (
    <div>
      {/* Hero Section */}
      <header className={styles.hero}>
        <div className={styles.heroTag}>{t('home.tag')}</div>
        <h1 className={styles.heroTitle}>
          {t('home.title')}
        </h1>
        <p className={styles.heroSubtitle}>
          {t('home.subtitle')}
        </p>
        <div className={styles.heroActions}>
          <Link href="/register" className="btn-primary">
            Start Free Trial
          </Link>
          <Link href="/book" className="btn-secondary">
            {t('home.ctaBook')}
          </Link>
        </div>
      </header>

      {/* Features Section */}
      <section className={styles.section} id="features">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>{t('home.featureTitle')}</h2>
          <p className={styles.sectionSubtitle}>
            {t('home.featureSubtitle')}
          </p>
        </div>

        <div className={styles.featureGrid}>
          <div className={`${styles.featureCard} glass-card`}>
            <span className={styles.featureIcon}>📞</span>
            <h3 className={styles.featureTitle}>AI Phone & Voice Agent</h3>
            <p className={styles.featureDesc}>
              A 24/7 human-like voice assistant that answers calls, checks real-time database availability, books tables, handles modifications, and sends SMS notifications.
            </p>
          </div>

          <div className={`${styles.featureCard} glass-card`}>
            <span className={styles.featureIcon}>🔮</span>
            <h3 className={styles.featureTitle}>AI No-Show Prediction</h3>
            <p className={styles.featureDesc}>
              Calculates probability risk scores for every reservation based on guest profile history and weather patterns, triggering automatic reminders for high-risk guests.
            </p>
          </div>

          <div className={`${styles.featureCard} glass-card`}>
            <span className={styles.featureIcon}>🧩</span>
            <h3 className={styles.featureTitle}>AI Seating Optimizer</h3>
            <p className={styles.featureDesc}>
              Automatically assigns tables matching party sizes and section configurations to increase seat utilization and keep server loads balanced.
            </p>
          </div>

          <div className={`${styles.featureCard} glass-card`}>
            <span className={styles.featureIcon}>📊</span>
            <h3 className={styles.featureTitle}>Smart Occupancy Dashboard</h3>
            <p className={styles.featureDesc}>
              A real-time visual grid mapping out tables, dining durations, occupied counts, dirty tables, and expected departures on one live dashboard.
            </p>
          </div>

          <div className={`${styles.featureCard} glass-card`}>
            <span className={styles.featureIcon}>💌</span>
            <h3 className={styles.featureTitle}>AI Marketing Engine</h3>
            <p className={styles.featureDesc}>
              Deploys smart emails and SMS texts to recover abandoned reservations, launch automated birthday offers, and win back lapsed customer segments.
            </p>
          </div>

          <div className={`${styles.featureCard} glass-card`}>
            <span className={styles.featureIcon}>🏢</span>
            <h3 className={styles.featureTitle}>Multi-Location Control</h3>
            <p className={styles.featureDesc}>
              Centralized platform for multi-location groups, allowing cross-location customer profile tracking, aggregated analytics, and subscription billing.
            </p>
          </div>
        </div>
      </section>

      {/* Pricing Section */}
      <section className={styles.section} style={{ borderTop: '1px solid var(--border-color)' }}>
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>SaaS Pricing Tiers</h2>
          <p className={styles.sectionSubtitle}>
            Choose the right subscription plan. Standard Developer Sandbox accounts are completely free.
          </p>
        </div>

        <div className={styles.pricingGrid}>
          <div className={`${styles.pricingCard} glass-card`}>
            <span className={styles.planName}>Starter</span>
            <h3 className={styles.planPrice}>$49 <span className={styles.pricePeriod}>/mo</span></h3>
            <ul className={styles.planFeatures}>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Up to 500 bookings/mo</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Real-time Seating Dashboard</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Interactive Booking Widget</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Basic SMS/Email Alerts</li>
            </ul>
            <Link href="/register" className="btn-secondary" style={{ width: '100%', textAlign: 'center' }}>
              Select Starter
            </Link>
          </div>

          <div className={`${styles.pricingCard} glass-card`} style={{ borderColor: 'var(--accent-gold)' }}>
            <span className={styles.popularBadge}>Most Popular</span>
            <span className={styles.planName}>Professional</span>
            <h3 className={styles.planPrice}>$99 <span className={styles.pricePeriod}>/mo</span></h3>
            <ul className={styles.planFeatures}>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Unlimited bookings</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> AI Seating Optimizer</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> AI No-Show Predictor</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Custom Staffing Forecasts</li>
            </ul>
            <Link href="/register" className="btn-primary" style={{ width: '100%', textAlign: 'center' }}>
              Select Professional
            </Link>
          </div>

          <div className={`${styles.pricingCard} glass-card`}>
            <span className={styles.planName}>Growth</span>
            <h3 className={styles.planPrice}>$199 <span className={styles.pricePeriod}>/mo</span></h3>
            <ul className={styles.planFeatures}>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Everything in Professional</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> AI Phone & Voice Agent</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> AI Marketing Automation</li>
              <li className={styles.planFeatureItem}><span className={styles.checkIcon}>✓</span> Multi-Location Analytics</li>
            </ul>
            <Link href="/register" className="btn-secondary" style={{ width: '100%', textAlign: 'center' }}>
              Select Growth
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ borderTop: '1px solid var(--border-color)', padding: '40px 20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        <p>© 2026 AI ROS. All rights reserved. Developed for high-performance restaurant operations.</p>
      </footer>
    </div>
  );
}

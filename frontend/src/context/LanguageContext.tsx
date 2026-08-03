'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';

type Language = 'en' | 'es' | 'fr';

interface Translations {
  [key: string]: {
    [key: string]: string | { [key: string]: string };
  };
}

const translations: Translations = {
  en: {
    nav: {
      home: 'Home',
      book: 'Book Table',
      myReservations: 'My Bookings',
      checkIn: 'QR Check-In',
      dashboard: 'Dashboard',
      crm: 'CRM Admin',
      login: 'Log In',
      logout: 'Log Out',
    },
    home: {
      tag: 'SaaS Operating System',
      title: 'AI Restaurant Operating System',
      subtitle: 'Experience the future of dining. Intelligent bookings, real-time visual floor plans, predictive analytics, AI voice receptionist, and contactless guest experiences.',
      ctaBook: 'Book A Table',
      ctaLogin: 'Admin Dashboard',
      featureTitle: 'Enterprise-Grade Features',
      featureSubtitle: 'Modern tools to streamline your daily floor management and boost restaurant revenue.',
    },
    loyalty: {
      title: 'AI ROS Loyalty Member',
      points: 'Points Balance',
      visits: 'Total Visits',
      level: 'Member Level',
      levelClassic: 'Classic',
      levelVip: 'Elite Gold',
      earnTip: 'Earn 10 points per dollar spent',
    },
    checkIn: {
      title: 'Guest Check-in',
      subtitle: 'Scan guest booking QR codes from confirmation emails or loyalty cards for instant seating.',
      cameraScan: 'Camera Scan',
      manualEntry: 'Manual Entry',
      verifyBtn: 'Verify & Check-In',
      scanNext: 'Scan Next Guest',
    }
  },
  es: {
    nav: {
      home: 'Inicio',
      book: 'Reservar',
      myReservations: 'Mis Reservas',
      checkIn: 'Registro QR',
      dashboard: 'Panel Control',
      crm: 'Administración',
      login: 'Ingresar',
      logout: 'Cerrar Sesión',
    },
    home: {
      tag: 'Sistema Operativo SaaS',
      title: 'Sistema de Restaurante con IA',
      subtitle: 'Experimente el futuro de la gastronomía. Reservas inteligentes, planos de planta en tiempo real, análisis predictivo, recepcionista de voz con IA y check-ins sin contacto.',
      ctaBook: 'Reservar Mesa',
      ctaLogin: 'Panel de Control',
      featureTitle: 'Funciones de Clase Empresarial',
      featureSubtitle: 'Herramientas modernas para agilizar la gestión diaria del salón y aumentar los ingresos.',
    },
    loyalty: {
      title: 'Miembro de Fidelidad AI ROS',
      points: 'Balance de Puntos',
      visits: 'Visitas Totales',
      level: 'Nivel de Miembro',
      levelClassic: 'Clásico',
      levelVip: 'Oro Élite',
      earnTip: 'Gane 10 puntos por cada dólar gastado',
    },
    checkIn: {
      title: 'Registro de Invitados',
      subtitle: 'Escanee los códigos QR de reserva de los correos electrónicos o tarjetas de fidelidad.',
      cameraScan: 'Escanear Cámara',
      manualEntry: 'Entrada Manual',
      verifyBtn: 'Verificar y Registrar',
      scanNext: 'Escanear Siguiente',
    }
  },
  fr: {
    nav: {
      home: 'Accueil',
      book: 'Réserver',
      myReservations: 'Mes Réservations',
      checkIn: 'Enregistrement QR',
      dashboard: 'Tableau de Bord',
      crm: 'Gestion CRM',
      login: 'Connexion',
      logout: 'Déconnexion',
    },
    home: {
      tag: 'Système d\'Exploitation SaaS',
      title: 'Système de Restauration IA',
      subtitle: 'Découvrez l\'avenir de la restauration. Réservations intelligentes, plans de table en temps réel, analyses prédictives, réceptionniste vocal IA et enregistrements sans contact.',
      ctaBook: 'Réserver une Table',
      ctaLogin: 'Console Admin',
      featureTitle: 'Fonctionnalités Professionnelles',
      featureSubtitle: 'Des outils modernes pour simplifier la gestion quotidienne de la salle et maximiser les revenus.',
    },
    loyalty: {
      title: 'Membre Fidélité AI ROS',
      points: 'Solde de Points',
      visits: 'Visites Totales',
      level: 'Niveau Membre',
      levelClassic: 'Classique',
      levelVip: 'Élite Or',
      earnTip: 'Gagnez 10 points par dollar dépensé',
    },
    checkIn: {
      title: 'Enregistrement des Invités',
      subtitle: 'Scannez les codes QR de réservation des e-mails ou des cartes de fidélité pour un accueil immédiat.',
      cameraScan: 'Scanner Caméra',
      manualEntry: 'Saisie Manuelle',
      verifyBtn: 'Vérifier et Enregistrer',
      scanNext: 'Scanner Suivant',
    }
  }
};

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (path: string) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [language, setLanguageState] = useState<Language>('en');

  useEffect(() => {
    // Load language preference from local storage if available
    const storedLang = localStorage.getItem('ros_lang') as Language;
    if (storedLang && ['en', 'es', 'fr'].includes(storedLang)) {
      setLanguageState(storedLang);
    }
  }, []);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('ros_lang', lang);
  };

  // Translation resolver for nested paths like "nav.home"
  const t = (path: string): string => {
    const keys = path.split('.');
    let current: any = translations[language];

    for (const key of keys) {
      if (current[key] === undefined) {
        // Fallback to English if translation is missing in the current language
        let engFallback: any = translations['en'];
        for (const fKey of keys) {
          if (engFallback[fKey] === undefined) return path; // Return path if not found in English
          engFallback = engFallback[fKey];
        }
        return typeof engFallback === 'string' ? engFallback : path;
      }
      current = current[key];
    }

    return typeof current === 'string' ? current : path;
  };

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
};

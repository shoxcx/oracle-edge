import React, { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { Download, Sparkles, HelpCircle, Menu, X } from 'lucide-react';
import Home from './pages/Home';
import FreePlan from './pages/FreePlan';
import About from './pages/About';
import {
  ORACLE_EDGE_LOGO_URL,
  ORACLE_EDGE_SITE_URL,
  useOracleEdgeRelease,
} from './utils/download';

const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

function AppLayout() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const release = useOracleEdgeRelease();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [location.pathname]);

  return (
    <div className="min-h-screen relative flex flex-col">
      {/* Subtle left edge bokeh matching Flores Studio spatial aesthetic */}
      <div className="hero-edge-bokeh" aria-hidden="true">
        <img src={ORACLE_EDGE_LOGO_URL} alt="" className="hero-edge-bokeh-img" />
      </div>

      {/* Top Spatial Navbar */}
      <header className="relative z-40 w-full max-w-[1380px] mx-auto px-[clamp(20px,4vw,54px)] pt-[26px]">
        <nav className="spatial-navbar">
          <Link to="/" className="nav-brand">
            <img
              src={ORACLE_EDGE_LOGO_URL}
              alt="Oracle Edge Logo"
              className="w-8 h-8 object-contain"
            />
            <span>Oracle Edge</span>
          </Link>

          {/* Centered Pill Dock */}
          <div className="nav-pill-dock">
            <Link
              to="/"
              className={`nav-pill-item ${location.pathname === '/' ? 'is-active' : ''}`}
            >
              <Download size={14} />
              <span>Télécharger</span>
            </Link>
            <Link
              to="/free"
              className={`nav-pill-item ${location.pathname === '/free' ? 'is-active' : ''}`}
            >
              <Sparkles size={14} />
              <span>Abonnement Free</span>
            </Link>
            <Link
              to="/about"
              className={`nav-pill-item ${location.pathname === '/about' ? 'is-active' : ''}`}
            >
              <HelpCircle size={14} />
              <span>C&apos;est quoi Oracle Edge ?</span>
            </Link>
          </div>

          {/* Right Actions */}
          <div className="nav-actions">
            <Link to="/free" className="nav-lang-link">
              <Sparkles size={13} />
              <span>Free • 0€</span>
            </Link>
            <a
              href={release.url}
              download={release.filename}
              className="nav-cta-pill"
            >
              <Download size={14} />
              <span>Installer</span>
            </a>
            <button
              className="nav-mobile-toggle"
              onClick={() => setMenuOpen(!menuOpen)}
              aria-label="Menu"
            >
              {menuOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>

          {/* Mobile Drawer */}
          {menuOpen && (
            <div className="nav-mobile-drawer md:hidden">
              <Link
                to="/"
                onClick={() => setMenuOpen(false)}
                className={`mobile-nav-link ${location.pathname === '/' ? 'is-active' : ''}`}
              >
                <Download size={16} />
                <span>Télécharger</span>
              </Link>
              <Link
                to="/free"
                onClick={() => setMenuOpen(false)}
                className={`mobile-nav-link ${location.pathname === '/free' ? 'is-active' : ''}`}
              >
                <Sparkles size={16} />
                <span>Abonnement Free</span>
              </Link>
              <Link
                to="/about"
                onClick={() => setMenuOpen(false)}
                className={`mobile-nav-link ${location.pathname === '/about' ? 'is-active' : ''}`}
              >
                <HelpCircle size={16} />
                <span>C&apos;est quoi Oracle Edge ?</span>
              </Link>
              <a
                href={release.url}
                download={release.filename}
                onClick={() => setMenuOpen(false)}
                className="frosted-primary-btn mt-2 w-full"
              >
                <Download size={15} />
                <span>Télécharger Gratuitement</span>
              </a>
            </div>
          )}
        </nav>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 flex flex-col">
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route path="/" element={<Home />} />
            <Route path="/free" element={<FreePlan />} />
            <Route path="/offre" element={<Navigate to="/free" replace />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AnimatePresence>
      </main>

      {/* Spatial Footer */}
      <footer className="silver-footer relative z-10 mt-auto">
        <div className="band-inner footer-split">
          <div>
            <div className="footer-brand-name">Oracle Edge — Flores Studio</div>
            <p className="footer-copy-line">
              Analyse quantitative Bourse &amp; Paris Sportifs sous Windows •{' '}
              <a
                href={ORACLE_EDGE_SITE_URL}
                className="underline decoration-white/30 hover:text-white hover:decoration-white"
              >
                flores-studio.tekao.fr/oracleedge
              </a>
            </p>
          </div>
          <div className="footer-nav-row">
            <Link to="/">Télécharger</Link>
            <Link to="/free">Abonnement Free</Link>
            <Link to="/about">C&apos;est quoi Oracle Edge ?</Link>
            <a href={release.url} download={release.filename}>
              Installateur Windows (.exe)
            </a>
            <a href="https://flores-studio.tekao.fr" target="_blank" rel="noreferrer">
              Flores Studio
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={BASE_PATH}>
      <AppLayout />
    </BrowserRouter>
  );
}

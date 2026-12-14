import { useEffect, useRef, useState } from 'react';
import SonicRing from './SonicRing.jsx';
import Community from './Community.jsx';
import Spaces from './Spaces.jsx';
import { motionsOff } from './sticker.js';
import './bolt-space.css';

const navigation = ['spaces', 'kits', 'about'];

export default function BoltSpace({ view, navigate, children, footer, kitPalette, cartControl, soundControl }) {
  const main = useRef();
  const header = useRef();
  const menuButton = useRef();
  const [menuOpen, setMenuOpen] = useState(false);
  const [launching, setLaunching] = useState(false);
  const inside = view !== 'entry' && view !== 'bolt-space';
  const showLaunch = launching && view === 'bolt-space';

  useEffect(() => {
    setMenuOpen(false);
    if (view !== 'bolt-space') setLaunching(false);
  }, [view]);

  useEffect(() => {
    if (!menuOpen) return;
    function dismiss(event) {
      if (!header.current?.contains(event.target)) setMenuOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [menuOpen]);

  function link(target, content, className) {
    return <a href={target === 'entry' ? '#' : '#' + target} onClick={event => {
      navigate(event, target);
      if (event.defaultPrevented && menuOpen) {
        if (target === view) menuButton.current?.focus();
        setMenuOpen(false);
      }
      if (event.defaultPrevented && view === 'entry' && target === 'bolt-space' && !motionsOff.matches) setLaunching(true);
    }}
      className={className} aria-current={view === target ? 'page' : undefined} key={target}>{content}</a>;
  }

  return <div className="bolt-site" data-view={view} data-launching={showLaunch || undefined}
    onKeyDown={event => {
      if (event.key === 'Escape' && menuOpen) {
        event.preventDefault();
        setMenuOpen(false);
        menuButton.current?.focus();
        return;
      }
      if (view !== 'entry' && event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')) {
        navigate(event, inside ? 'bolt-space' : 'entry');
      }
    }}>
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      <defs>
        <filter id="lightning-logo-transparency" x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feColorMatrix in="SourceGraphic" type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  12.75 0 -12.75 0 8.25" />
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        <filter id="welcome-transparency" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1.5 1.5 1.5 0 0" />
        </filter>
      </defs>
    </svg>
    <SonicRing view={view} />
    {view !== 'entry' && <a className="skip" href="#main-content" onClick={event => { event.preventDefault(); main.current.querySelector('[data-active="true"] h1')?.focus(); }}>skip to content</a>}
    <header ref={header} className="bolt-header" inert={view === 'entry'}>
      <a href="#bolt-space" className="bolt-brand" aria-label="lightning home" onClick={event => navigate(event, 'bolt-space')}>
        <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
          <image href="/assets/lightning-logo.png" width="48" height="48" filter="url(#lightning-logo-transparency)" />
        </svg>
      </a>
      <nav className="bolt-nav" aria-label="primary">
        {view === 'kits' && cartControl}
        {view !== 'entry' && soundControl}
        <button ref={menuButton} type="button" className="bolt-menu-toggle" aria-label={menuOpen ? 'close navigation' : 'open navigation'}
          aria-controls="bolt-nav-links" aria-expanded={menuOpen} onClick={() => setMenuOpen(open => !open)}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d={menuOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 6h16M4 12h16M4 18h16'} />
          </svg>
        </button>
        <div id="bolt-nav-links" className="bolt-nav-links" data-open={menuOpen}>
          {link('bolt-space', 'bolt space', 'bolt-nav-link bolt-nav-inner')}
          {navigation.slice(0, 2).map(target => link(target, target, 'bolt-nav-link bolt-nav-inner'))}
          {link('about', 'about', 'bolt-nav-link')}
        </div>
      </nav>
    </header>
    <main className="bolt-main" id="main-content" ref={main}>
      <section className="bolt-layer bolt-entry" data-active={view === 'entry'} inert={view !== 'entry'} aria-labelledby="entry-title">
        <h1 id="entry-title" className="sr-only" tabIndex="-1">bolt space.</h1>
        {link('bolt-space', 'enter', 'bolt-enter')}
      </section>
      <section className="bolt-layer bolt-welcome" data-active={view === 'bolt-space'} inert={view !== 'bolt-space'} aria-labelledby="welcome">
        <div className="welcome-content" onAnimationEnd={event => { if (event.animationName === 'entry-wordmark') setLaunching(false); }}>
          <h1 id="welcome" tabIndex="-1"><img src="/assets/bolt-space-welcome.png" alt="you have entered bolt space." width="1400" height="460" fetchPriority="high" /></h1>
          <nav className="welcome-actions" aria-label="explore Bolt Space">
            {link('spaces', 'spaces', 'bolt-pill')}
            {link('kits', 'kits', 'bolt-pill')}
          </nav>
        </div>
      </section>
      <section className="bolt-layer bolt-spaces" data-active={view === 'spaces'} inert={view !== 'spaces'} aria-labelledby="spaces-title">
        <Spaces />
      </section>
      <section className="bolt-layer bolt-kits" data-active={view === 'kits'} data-kit-palette={kitPalette}
        inert={view !== 'kits'} aria-labelledby="kits-title">
        {children}
      </section>
      <section className="bolt-layer bolt-community" data-active={view === 'community'} inert={view !== 'community'} aria-labelledby="community-title">
        {view === 'community' && <Community soundControl={soundControl} />}
      </section>
      <section className="bolt-layer bolt-about" data-active={view === 'about'} inert={view !== 'about'} aria-labelledby="about-title">
        <div className="about-content">
          <h1 id="about-title" tabIndex="-1">about us<span>.</span></h1>
          <p className="about-lead">as the news calls us; culture shifting📣📣📣</p>
          <p>
            you’ve alr seen us signs of us EVERYWHERE, a run club that
            hyper-scaled to a multi-format multi-purpose multi-city third space bcs the lightning bolts here PUT
            THEMSELVES OUT THERE significantly increasing our chances for success, luck, oppurtunity, relationships,
            experiences EVERYTHING
          </p>
        </div>
      </section>
    </main>
    {view !== 'entry' && footer}
  </div>;
}

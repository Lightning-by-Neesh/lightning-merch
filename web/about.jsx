import { createRoot } from 'react-dom/client';
import '../bolt.css';
import '../info/policy.css';
import './about.css';

function About() {
  return <>
  <a className="skip" href="#content">Skip to content</a>
  <main id="content" tabIndex={-1}>
    <article className="policy about-page">
      <header className="policy-header">
        <a href="/" className="back-link">Collection</a>
        <h1>About us</h1>
        <p className="about-statement">Put yourself out there.</p>
        <p>Running and friendship. Started by Neesh, here in Sri Lanka.</p>
        <a className="about-shop" href="/">Explore the collection</a>
      </header>
      <div className="policy-sections">
        <section>
          <div className="about-photos">
            <img src="/assets/about-neesh-running.jpg" width="480" height="640" alt="Neesh out running" />
            <img src="/assets/about-the-community.jpg" width="480" height="640" alt="The Lightning running community together" />
          </div>
          <h2>How it started</h2>
          <p>After finding friendship through running in London, Anish “Neesh” Wickremasinghe brought that feeling home to Colombo. Lightning began with a run club and grew into a place to meet people around a shared activity.</p>
          <p>Lightning Kits is the crew’s shop. The tee and tank carry the bolt you’ll see at Lightning spaces around Colombo.</p>
        </section>
        <section aria-labelledby="about-kits">
          <h2 id="about-kits">The kits</h2>
          <div className="about-kits">
            <a href="/#tee"><figure>
              <img src="/assets/tee-sketch-v2.webp" width="492" height="450" alt="Lightning tee illustration" />
              <figcaption>Shop the tee</figcaption>
            </figure></a>
            <a href="/#tank"><figure>
              <img src="/assets/tank-sketch-v2.webp" width="492" height="474" alt="Lightning tank illustration" />
              <figcaption>Shop the tank</figcaption>
            </figure></a>
          </div>
        </section>
        <section>
          <h2>How to reserve a kit</h2>
          <p>Choose a kit and size, then place your reservation at checkout. Keep your order code handy. We’ll message you with payment instructions and let you know when your kit is ready and which Lightning space to collect it from.</p>
          <p>For help with a reservation, exchange or refund, see <a href="/info/delivery-returns.html">Delivery &amp; returns</a> or <a href="/info/contact.html">contact the crew</a>.</p>
        </section>
        <section>
          <h2>Who runs the shop</h2>
          <p>Lightning Kits is operated by <strong>PowerHouse Walter (Pvt) Ltd</strong>.</p>
          <address>14/4 Ward Place, Colombo 07, Sri Lanka<br />
            <a href="tel:+94766672557">+94 76 667 2557</a><br />
            <a href="mailto:hello@powerhousewalter.com">hello@powerhousewalter.com</a>
          </address>
          <p>For news from the crew, find <a href="https://www.instagram.com/lightningbyneesh/">@lightningbyneesh on Instagram</a>.</p>
        </section>
      </div>
    </article>
  </main>
  <footer className="shop-foot">
    <nav aria-label="Shop information">
      <a href="/about" aria-current="page">About us</a>
      <a href="/info/delivery-returns.html">Delivery &amp; returns</a>
      <a href="/info/privacy.html">Privacy</a>
      <a href="/info/terms.html">Terms</a>
      <a href="/info/contact.html">Contact</a>
    </nav>
  </footer>
  </>;
}

createRoot(document.getElementById('root')).render(<About />);

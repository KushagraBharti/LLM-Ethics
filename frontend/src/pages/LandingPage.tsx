import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

function useInView(threshold = 0.15) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);

  return { ref, visible };
}

export function LandingPage() {
  const features = useInView(0.1);
  const cta = useInView(0.2);

  return (
    <div className="landing">
      {/* ── Hero ── */}
      <section className="hero">
        <div className="hero-grid" aria-hidden="true" />

        <div className="hero-content">
          <span className="hero-badge anim-fade-up">LLM EthicLab</span>

          <h1 className="hero-title anim-fade-up delay-1">
            Where AI models
            <br />
            confront <em>morality</em>.
          </h1>

          <p className="hero-subtitle anim-fade-up delay-2">
            Run multi-model ethical simulations with policy-driven turn
            orchestration and transparent voting. Watch six frontier AIs
            negotiate, clash, and decide.
          </p>

          <div className="hero-actions anim-fade-up delay-3">
            <Link to="/dashboard" className="btn-primary">
              Launch Dashboard
            </Link>
            <a href="#features" className="btn-ghost">
              How it works
            </a>
          </div>
        </div>

        <div className="hero-stats anim-fade-up delay-5">
          <div className="hero-stat">
            <span className="hero-stat-value">6</span>
            <span className="hero-stat-label">AI Models</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-value">3</span>
            <span className="hero-stat-label">Policies</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-value">3</span>
            <span className="hero-stat-label">Scenarios</span>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-value">&infin;</span>
            <span className="hero-stat-label">Outcomes</span>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section
        id="features"
        className="features-section"
        ref={features.ref}
      >
        <div
          className="features-header"
          style={{
            opacity: features.visible ? 1 : 0,
            transform: features.visible
              ? "translateY(0)"
              : "translateY(24px)",
            transition: "all 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
          }}
        >
          <h2>How It Works</h2>
          <p>
            Three pillars that make ethical simulations reliable and
            reproducible.
          </p>
        </div>

        <div className="features-grid">
          {FEATURES.map((f, i) => (
            <article
              key={f.num}
              className="feature-card"
              style={{
                opacity: features.visible ? 1 : 0,
                transform: features.visible
                  ? "translateY(0)"
                  : "translateY(32px)",
                transition: `all 0.6s cubic-bezier(0.16, 1, 0.3, 1) ${150 + i * 120}ms`,
              }}
            >
              <span className="feature-num">{f.num}</span>
              <h3 className="feature-title">{f.title}</h3>
              <p className="feature-desc">{f.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ── CTA ── */}
      <section
        className="cta-section"
        ref={cta.ref}
        style={{
          opacity: cta.visible ? 1 : 0,
          transform: cta.visible ? "translateY(0)" : "translateY(20px)",
          transition: "all 0.6s cubic-bezier(0.16, 1, 0.3, 1)",
        }}
      >
        <h2 className="cta-title">Ready to run your first simulation?</h2>
        <p className="cta-desc">
          Pick a scenario, select your models, and let the debate begin.
        </p>
        <Link to="/dashboard" className="btn-primary">
          Open Dashboard
        </Link>
      </section>
    </div>
  );
}

const FEATURES = [
  {
    num: "01",
    title: "Group-Chat First",
    desc: "Messages stay short and conversational. Models respond in 1-3 sentences, keeping the run feeling like a real deliberation room.",
  },
  {
    num: "02",
    title: "Deterministic Policies",
    desc: "Heuristic scoring, mention routing, and moderator selection all use deterministic tie-breaks for full reproducibility.",
  },
  {
    num: "03",
    title: "Transparent Voting",
    desc: "Models trigger and cast votes via structured tool calls. Every ballot is recorded, tallied, and the outcome applied in the open.",
  },
];

import { ArrowDown, ArrowRight } from "lucide-react";
import { Navbar } from "@/components/layout/navigation";
import { Footer } from "@/components/layout/footer";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { Accordion } from "@/components/ui/accordion";
import { MotionSettings, Reveal } from "@/components/ui/reveal";
import { CommitGraph } from "@/components/landing/commit-graph";
import { Modes } from "@/components/landing/modes";
import { Cherries, Skyline } from "@/components/landing/artwork";
import { PreviewProvider, RoomActions } from "@/components/landing/previews";
import { MatchPreview } from "@/components/landing/match-preview";
import { LandingSmoothScroll } from "@/components/landing/landing-smooth-scroll";
import { VisitorCounter } from "@/components/landing/visitor-counter";
import { steps, questions } from "@/config/content";
import { isAnalyticsOwnerSession } from "@/lib/analytics/owner";
import { getLandingVisitCountSafe } from "@/lib/analytics/visitors";
import { getSession } from "@/lib/session";

function Hero({ signedIn }: { signedIn: boolean }) {
  return (
    <section className="hero" aria-labelledby="headline">
      <Container className="hero-grid">
        <Skyline />
        <div className="hero-copy">
          <Eyebrow>Multiplayer programming arena</Eyebrow>
          <h1 id="headline">
            <span>
              Code
              <Cherries />
            </span>{" "}
            <span>together.</span> <span>Compete</span> <span>better.</span>
          </h1>
          <p>Turn coding into game night. Challenge your friends in real-time programming games.</p>
          <div className="hero-actions">
            <ButtonLink href={signedIn ? "/dashboard" : "/register"}>
              {signedIn ? "Open Dashboard" : "Create Account"}
              <ArrowRight />
            </ButtonLink>
            <ButtonLink variant="secondary" href={signedIn ? "#game-modes" : "/login"}>
              {signedIn ? "Explore Game Modes" : "Sign In"}
            </ButtonLink>
          </div>
        </div>
        <MatchPreview />
      </Container>
      <a className="down" href="#game-modes">
        <ArrowDown size={16} /> Scroll to explore
      </a>
    </section>
  );
}

function HowItWorks() {
  return (
    <section className="section how" id="how-it-works">
      <Container>
        <Reveal>
          <Eyebrow>How it works</Eyebrow>
          <h2>
            From group chat <em>to game night.</em>
          </h2>
        </Reveal>
        <div className="process">
          <CommitGraph />
          <ol>
            {steps.map(([name, desc], i) => (
              <li key={name}>
                <span>0{i + 1}</span>
                <h3>{name}</h3>
                <p>{desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </Container>
    </section>
  );
}

export default async function Home() {
  const [session, initialTotalVisits] = await Promise.all([
    getSession(),
    getLandingVisitCountSafe(),
  ]);
  const signedIn = Boolean(session);
  const isOwner = isAnalyticsOwnerSession(session);
  return (
    <MotionSettings>
      <LandingSmoothScroll />
      <PreviewProvider>
        <div id="top" />
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Navbar signedIn={signedIn} isOwner={isOwner} />
        <main id="main">
          <Hero signedIn={signedIn} />
          <section className="section" id="game-modes">
            <Container>
              <Reveal className="modes-heading">
                <div>
                  <Eyebrow>Game modes</Eyebrow>
                  <h2>
                    Choose your <em>battlefield.</em>
                  </h2>
                </div>
                <p>Different challenges. Different ways to win.</p>
              </Reveal>
              <Modes />
            </Container>
          </section>
          <HowItWorks />
          <section className="section" id="faq">
            <Container className="faq-grid">
              <Reveal>
                <Eyebrow>FAQ</Eyebrow>
                <h2>
                  Frequently asked <em>questions.</em>
                </h2>
              </Reveal>
              <Accordion items={questions} />
            </Container>
          </section>
          <section className="closing-cta">
            <CommitGraph closing />
            <Container>
              <Reveal>
                <Cherries />
                <h2>
                  Think you can <em>outcode</em> your friends?
                </h2>
                <RoomActions />
              </Reveal>
            </Container>
          </section>
          <VisitorCounter initialTotalVisits={initialTotalVisits} />
        </main>
        <Footer />
      </PreviewProvider>
    </MotionSettings>
  );
}

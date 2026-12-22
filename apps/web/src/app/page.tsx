import { ArrowDown } from "lucide-react";
import { Navbar } from "@/components/layout/navigation";
import { Footer } from "@/components/layout/footer";
import { Container, Eyebrow } from "@/components/ui/primitives";
import { Accordion } from "@/components/ui/accordion";
import { MotionSettings, Reveal } from "@/components/ui/reveal";
import { CommitGraph } from "@/components/landing/commit-graph";
import { Modes } from "@/components/landing/modes";
import { Cherries, Skyline } from "@/components/landing/artwork";
import { PreviewProvider, RoomActions } from "@/components/landing/previews";
import { MatchPreview } from "@/components/landing/match-preview";
import { steps, questions } from "@/config/content";

function Hero() {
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
          <RoomActions />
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

export default function Home() {
  return (
    <MotionSettings>
      <PreviewProvider>
        <div id="top" />
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Navbar />
        <main id="main">
          <Hero />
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
        </main>
        <Footer />
      </PreviewProvider>
    </MotionSettings>
  );
}

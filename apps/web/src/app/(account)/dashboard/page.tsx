import type { Metadata } from "next";
import {
  ArrowUpRight,
  BarChart3,
  Clock,
  Code2,
  DoorOpen,
  GitCommitHorizontal,
  History,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { ProfileAvatar } from "@/components/account/profile-avatar";
import { getRoomModeMeta, ROOM_STATUS_LABELS } from "@/components/rooms/room-helpers";
import { ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { modes } from "@/config/content";
import { isMultiplayerEnabled } from "@/config/deployment";
import { skills, languages } from "@/config/profile";
import { getPrisma } from "@/lib/db";
import { listPublishedProblemsForUser } from "@/lib/execution/problems";
import { getActiveRoomForUser } from "@/lib/rooms/service";
import { requireProfile } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard | outcode" };

export default async function DashboardPage() {
  const profile = await requireProfile();
  const prisma = getPrisma();
  const multiplayerEnabled = isMultiplayerEnabled();
  const [activeRoom, practiceProblems] = await Promise.all([
    multiplayerEnabled ? getActiveRoomForUser(prisma, profile.userId) : Promise.resolve(null),
    listPublishedProblemsForUser(prisma, profile.userId),
  ]);
  const activeMode = activeRoom ? getRoomModeMeta(activeRoom.mode) : null;
  const completed = profile.skillClassification !== "unranked";
  const solvedCount = practiceProblems.filter((p) => p.completionStatus === "solved").length;

  return (
    <main id="main" className="dashboard-page">
      <Container>
        <Eyebrow>Player dashboard</Eyebrow>
        <h1>Welcome, {profile.displayName}.</h1>
        <p>Your home for coding practice and future matches.</p>

        <div className="dashboard-grid">
          <section className="dashboard-panel" aria-labelledby="profile-heading">
            <h2 id="profile-heading">Your profile</h2>
            <div className="profile-identity">
              <ProfileAvatar
                avatar={profile.avatar}
                displayName={profile.displayName}
                imageSrc={profile.avatarFile ? `/api/avatar/${profile.avatarFile}` : null}
              />
              <div>
                <p className="dashboard-display-name">{profile.displayName}</p>
                <p>@{profile.username}</p>
              </div>
            </div>
            <dl className="profile-details">
              <div>
                <dt>Preferred language</dt>
                <dd>{languages[profile.language]}</dd>
              </div>
              <div>
                <dt>Provisional skill classification</dt>
                <dd>{skills[profile.skillClassification]}</dd>
              </div>
            </dl>
            <ButtonLink href="/profile" variant="secondary">
              <Pencil aria-hidden="true" /> Edit profile
            </ButtonLink>
          </section>

          <section
            className="dashboard-panel first-commit-panel"
            aria-labelledby="first-commit-heading"
          >
            <div className="dashboard-card-top">
              <span className="dashboard-icon">
                <GitCommitHorizontal aria-hidden="true" size={26} />
              </span>
              <span className="dashboard-status">
                {completed ? "Completed" : "Optional assessment"}
              </span>
            </div>
            <h2 id="first-commit-heading">First Commit</h2>
            <p>
              An optional programming placement assessment to help establish your provisional skill
              classification.
            </p>
            <p>
              {completed
                ? "Your results are saved and your provisional classification is reflected on your profile."
                : "Answer 10 questions to receive a provisional classification. Competitive ranking is a separate feature."}
            </p>
            <ButtonLink href="/first-commit">
              {completed ? "View First Commit results" : "Explore First Commit"}{" "}
              <ArrowUpRight aria-hidden="true" />
            </ButtonLink>
          </section>
        </div>

        <section
          className="dashboard-section dashboard-panel dashboard-rooms-panel"
          aria-labelledby="practice-heading"
        >
          <div className="dashboard-card-top">
            <span className="dashboard-icon">
              <Code2 aria-hidden="true" size={24} />
            </span>
            <span className="dashboard-status">
              {practiceProblems.length} {practiceProblems.length === 1 ? "problem" : "problems"} ·{" "}
              {solvedCount} solved
            </span>
          </div>
          <div>
            <h2 id="practice-heading">Practice library</h2>
            <p>
              Open the coding workbench to work through curated Python, C++, and JavaScript problems
              with syntax highlighting, starter templates, and sample test cases.
            </p>
          </div>
          <div className="room-action-row">
            <ButtonLink href="/practice">
              Open practice library <ArrowUpRight aria-hidden="true" />
            </ButtonLink>
          </div>
        </section>

        <section
          className="dashboard-section dashboard-panel dashboard-rooms-panel"
          aria-labelledby="rooms-heading"
        >
          <div className="dashboard-card-top">
            <span className="dashboard-icon">
              <Users aria-hidden="true" size={24} />
            </span>
            <span className="dashboard-status">
              {!multiplayerEnabled
                ? "Local LAN host"
                : activeRoom
                  ? `Active room · ${activeRoom.formattedCode}`
                  : "Private lobbies"}
            </span>
          </div>

          {!multiplayerEnabled ? (
            <>
              <div>
                <h2 id="rooms-heading">LAN multiplayer matches</h2>
                <p>
                  Live Code Rush rooms run on the local LAN multiplayer host with isolated sandbox
                  grading. Generate a 60-second one-time code to sign in on the host PC over HTTPS
                  without typing your password there.
                </p>
              </div>
              <div className="room-action-row">
                <ButtonLink href="/lan-connect">
                  Connect to a LAN match <ArrowUpRight aria-hidden="true" />
                </ButtonLink>
              </div>
            </>
          ) : activeRoom && activeMode ? (
            <>
              <div className="dashboard-rooms-body">
                <div>
                  <h2 id="rooms-heading">Active room: {activeRoom.name}</h2>
                  <p>
                    You are currently in <strong>{activeRoom.formattedCode}</strong> (
                    {activeMode.name}, {activeMode.format}). Return to your lobby or manage your
                    room from the Rooms hub.
                  </p>
                </div>
                <span className="room-status-pill" data-status={activeRoom.status}>
                  <Clock size={14} aria-hidden="true" />
                  {ROOM_STATUS_LABELS[activeRoom.status]}
                </span>
              </div>
              <div className="room-action-row">
                <ButtonLink href={`/rooms/${activeRoom.code}`}>
                  Return to room <ArrowUpRight aria-hidden="true" />
                </ButtonLink>
                <ButtonLink href="/rooms" variant="secondary">
                  Rooms hub
                </ButtonLink>
              </div>
            </>
          ) : (
            <>
              <div>
                <h2 id="rooms-heading">Multiplayer rooms</h2>
                <p>
                  Create a private room with a six-character invite code or join a friend&apos;s
                  lobby from the Rooms hub.
                </p>
              </div>
              <div className="room-action-row">
                <ButtonLink href="/rooms#create-room">
                  <Plus aria-hidden="true" /> Create a room
                </ButtonLink>
                <ButtonLink href="/rooms#join-room" variant="secondary">
                  <DoorOpen aria-hidden="true" /> Join a room
                </ButtonLink>
              </div>
            </>
          )}
        </section>

        <section className="dashboard-section" id="game-modes" aria-labelledby="modes-heading">
          <div className="dashboard-section-heading">
            <div>
              <h2 id="modes-heading">Game modes</h2>
              <p>Six planned ways to practice and play together.</p>
            </div>
            <ButtonLink href="/#game-modes" variant="quiet">
              Explore rules <ArrowUpRight aria-hidden="true" />
            </ButtonLink>
          </div>
          <ul className="dashboard-mode-grid">
            {modes.map((mode) => (
              <li key={mode.id} className={`dashboard-mode ${mode.id}`}>
                <div className="dashboard-card-top">
                  <span className="dashboard-icon">
                    <mode.icon aria-hidden="true" size={24} />
                  </span>
                  <span className="dashboard-status">Coming Soon</span>
                </div>
                <h3>{mode.name}</h3>
                <p>{mode.description}</p>
                <small>
                  {mode.format} · {mode.style}
                </small>
              </li>
            ))}
          </ul>
        </section>

        <div className="dashboard-grid dashboard-section">
          <section className="dashboard-panel" aria-labelledby="stats-heading">
            <span className="dashboard-icon">
              <BarChart3 aria-hidden="true" size={24} />
            </span>
            <h2 id="stats-heading">Player statistics</h2>
            <p>
              No statistics available yet. Match statistics will appear when playable games and
              verified results are available.
            </p>
            <dl className="dashboard-stat-list">
              <div>
                <dt>Matches played</dt>
                <dd>—</dd>
              </div>
              <div>
                <dt>Wins</dt>
                <dd>—</dd>
              </div>
              <div>
                <dt>Win rate</dt>
                <dd>—</dd>
              </div>
            </dl>
          </section>
          <section className="dashboard-panel" aria-labelledby="activity-heading">
            <span className="dashboard-icon">
              <History aria-hidden="true" size={24} />
            </span>
            <h2 id="activity-heading">Recent activity</h2>
            <p>
              No match activity yet. Your completed matches will appear here when gameplay becomes
              available.
            </p>
          </section>
        </div>
      </Container>
    </main>
  );
}

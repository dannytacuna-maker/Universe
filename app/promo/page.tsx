import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import {
  FeatureShowcase,
  type FeatureItem,
} from "./feature-showcase";
import { PromoFaq } from "./promo-faq";
import { PromoHeader } from "./promo-header";
import { PromoStartCard } from "./promo-start-card";
import styles from "./promo.module.css";

export const metadata: Metadata = {
  title: "Nimbus — Your personal operating system",
  description:
    "A personal OS built around you — communicate with Nimbus, shape your day, and request new sections that get built for how you live.",
  openGraph: {
    title: "Nimbus — Your personal operating system",
    description:
      "Personalized for you. Talk to Nimbus, Approve changes, and grow the OS around the person you are.",
    images: [{ url: "/marketing/nimbus-promo/01-home.png" }],
  },
};

const CREATOR_URL = "https://daniel-acuna.vercel.app/";
const OPEN_HREF = "/";
const ICON = "/apple-touch-icon.png";
const HERO_POSE =
  "/brand/nimbus/character/poses/nimbus-hero-front-pinned.png";

const features: FeatureItem[] = [
  {
    id: "home",
    title: "One cockpit for the day.",
    lead: "Stop bouncing between seven apps just to know what’s next.",
    body: "Home gathers the lived day in one glance: a greeting that knows you, a week strip for rhythm, today’s timeline, training heat, reading progress, and Focus for what still needs a hand.",
    insights: [
      {
        label: "See the week",
        detail:
          "Shape of the week at a glance — work, training, and focus without opening the calendar.",
      },
      {
        label: "Know what’s next",
        detail:
          "Timed blocks stack in order so priority stays obvious.",
      },
      {
        label: "Feel the streak",
        detail:
          "Training heat as a soft map — consistency, not spreadsheet guilt.",
      },
      {
        label: "Keep Focus close",
        detail:
          "Next-up work and reminders stay parked beside the day.",
      },
    ],
    images: [
      {
        src: "/marketing/nimbus-promo/01-home.png",
        alt: "Nimbus Home dashboard with greeting, week strip, and Focus",
      },
    ],
    character:
      "/brand/nimbus/character/actions/nimbus-action-working-shadow-512.png",
    characterSide: "right",
    layout: "stack",
  },
  {
    id: "assistant",
    title: "Nimbus helps you run the day.",
    lead: "Ask simply. He answers with clear day cards — then proposes, you Approve.",
    caption:
      "Paste a schedule photo or ask what’s next. Days show as agenda cards, not walls of text. Want a new section? Ask — he’ll put it in the works and notify you when it’s on your OS.",
    insights: [],
    images: [
      {
        src: "/marketing/nimbus-promo/09-assistant.png",
        alt: "Nimbus assistant rail answering what’s on today",
      },
    ],
    character:
      "/brand/nimbus/character/actions/nimbus-action-relaxing-shadow-512.png",
    layout: "spotlight",
  },
  {
    id: "schedule",
    title: "Time that connects to your life.",
    lead: "Plan the week you actually live — classes, training, and work in one place.",
    body: "Multi-day clarity when you need depth; week and month when you need horizon. Events carry domain context so jumping from a block into the right surface takes one click.",
    insights: [
      {
        label: "Multi-day views",
        detail:
          "Stretch across 2–4 days when planning matters more than a crowded grid.",
      },
      {
        label: "Domain-aware events",
        detail:
          "Blocks remember career, training, or focus — and jump you there.",
      },
      {
        label: "Import with Nimbus",
        detail:
          "Paste or drop a schedule photo; Approve once; classes land on the right weekdays.",
      },
    ],
    images: [
      {
        src: "/marketing/nimbus-promo/02-schedule.png",
        alt: "Nimbus Schedule four-day calendar with work and training blocks",
      },
    ],
    character:
      "/brand/nimbus/character/actions/nimbus-action-thinking-shadow-512.png",
    characterSide: "left",
    layout: "stack",
  },
  {
    id: "boards",
    title: "Ship the work. Catch the thoughts.",
    lead: "Projects and sticky notes stay beside the day — not lost in another empty doc.",
    insights: [
      {
        label: "Kanban stages",
        detail:
          "To do, in progress, in review, done — drag with intent, not ceremony.",
        shot: 0,
      },
      {
        label: "Photo covers",
        detail:
          "In-progress cards can carry the surface you are building.",
        shot: 0,
      },
      {
        label: "Sticky capture",
        detail:
          "Color tones and rearrange make quick thoughts stick.",
        shot: 1,
      },
      {
        label: "Beside Focus",
        detail:
          "Notes and next-up work share one stage.",
        shot: 1,
      },
    ],
    images: [
      {
        src: "/marketing/nimbus-promo/03-projects.png",
        alt: "Nimbus Projects board with photo covers on in-progress work",
      },
      {
        src: "/marketing/nimbus-promo/04-notes.png",
        alt: "Nimbus sticky notes board",
      },
    ],
    character:
      "/brand/nimbus/character/actions/nimbus-action-celebrating-shadow-512.png",
    layout: "duo",
  },
];

const faqs = [
  {
    q: "What is Nimbus?",
    a: "A personal operating system for your day — schedule, work, training, reading, and notes — built around you. You can talk to Nimbus himself to change that OS and ask for new sections that get built for how you live.",
  },
  {
    q: "What does talking to Nimbus do?",
    a: "He answers with clear day agenda cards, proposes calendar, notes, and projects you Approve, and can take a request for a new section on your OS. Paste a schedule photo to import classes. Section requests go in the works — you’ll be notified when they’re ready.",
  },
  {
    q: "Is it ready to use?",
    a: "Nimbus is in pre-release. It’s already live with early users while the wider release stays coming soon.",
  },
  {
    q: "Can I try a demo?",
    a: "Yes. Open Nimbus to sign in. Demo accounts include rich sample data so you can explore Home, Schedule, Projects, Notes, and chat with Nimbus.",
  },
  {
    q: "Who is it for?",
    a: "People who want one cockpit for the day — students, founders, and anyone juggling work, training, and personal projects without living in ten apps.",
  },
  {
    q: "Who built this?",
    a: "Daniel Acuña Torres. You can read more on his portfolio and reach out from there if you want early access tailored to how you work.",
  },
] as const;

export default function NimbusPromoPage() {
  return (
    <div className={`nimbus-promo-page ${styles.page}`}>
      <PromoHeader />

      <main className={styles.main} id="content">
        <section
          aria-labelledby="promo-hero-title"
          className={styles.heroShell}
          id="product"
        >
          <div className={styles.billboard}>
            <p className={styles.eyebrow}>
              <span className={styles.badge}>Coming soon</span>
              Personal OS
            </p>
            <h1 className={styles.heroTitle} id="promo-hero-title">
              Your personal operating system.
            </h1>
            <p className={styles.heroBody}>
              Built around you — the person you are and the life you’re
              building. Talk to Nimbus, shape your day, and ask for new
              sections that get constructed for how you actually live.
            </p>
            <p className={styles.heroStatus}>
              Already live with early users while the wider release stays
              coming soon.
            </p>
            <Link className={styles.pillCta} href={OPEN_HREF}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt=""
                className={styles.pillIcon}
                height={30}
                src={ICON}
                width={30}
              />
              Open Nimbus
            </Link>

            <div className={styles.heroIconStage} aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                alt=""
                className={styles.heroIcon}
                height={1024}
                src={HERO_POSE}
                width={1024}
              />
            </div>
          </div>
        </section>

        <section aria-label="Product surfaces" className={styles.featureStack}>
          {features.map((feature) => (
            <FeatureShowcase feature={feature} key={feature.id} />
          ))}
        </section>

        <section
          aria-labelledby="faq-title"
          className={styles.faqShell}
          id="faq"
        >
          <div className={styles.faqCard}>
            <h2 id="faq-title">FAQ</h2>
            <p className={styles.faqLead}>
              What Nimbus is — and what makes it yours — before you open the
              app.
            </p>
            <PromoFaq items={faqs} />
          </div>
        </section>

        <section
          aria-labelledby="start-title"
          className={styles.startShell}
          id="start"
        >
          <div className={styles.startCard}>
            <h2 id="start-title">Ready when you are.</h2>
            <p>
              Step into the same welcome you get at sign-in. Explore the demo,
              then open your calm OS — personalized for you.
            </p>
            <PromoStartCard />
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <a
            className={styles.createdBy}
            href={CREATOR_URL}
            rel="noopener noreferrer"
            target="_blank"
          >
            <Image
              alt="Daniel Acuña Torres"
              className={styles.createdByPhoto}
              height={40}
              src="/marketing/creator/daniel-headshot.jpg"
              width={40}
            />
            <span>
              <small>Created by</small>
              Daniel Acuña Torres
            </span>
          </a>

          <div className={styles.footerMeta}>
            <p>© {new Date().getFullYear()} Nimbus</p>
            <div className={styles.footerLinks}>
              <Link href="/">Open Nimbus</Link>
              <a href={CREATOR_URL} rel="noopener noreferrer" target="_blank">
                Portfolio
              </a>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}

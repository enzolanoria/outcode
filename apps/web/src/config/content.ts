import {
  Bug,
  EyeOff,
  PanelsTopLeft,
  Route,
  SquareTerminal,
  Zap,
  type LucideIcon,
} from "lucide-react";

export const brandName = "outcode";

export const navigation = [
  { href: "#game-modes", label: "Game Modes" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#faq", label: "FAQ" },
];

type GameMode = {
  id: string;
  name: string;
  icon: LucideIcon;
  description: string;
  format: string;
  style: "Competitive" | "Cooperative";
  rules: string[];
};

export const modes = [
  {
    id: "rush",
    name: "Code Rush",
    icon: Zap,
    description: "Race your friends to the first correct solution.",
    format: "Free-for-all",
    style: "Competitive",
    rules: [
      "Everyone gets the same problem and starts together.",
      "Submit a solution to check it against the test cases.",
      "The first player to pass every test wins.",
    ],
  },
  {
    id: "hunt",
    name: "Bug Hunt",
    icon: Bug,
    description: "Track down the bug in a broken program and fix it first.",
    format: "Free-for-all",
    style: "Competitive",
    rules: [
      "Read the expected behavior and inspect the faulty code.",
      "Patch the program without changing what it needs to do.",
      "Win by getting all tests to pass first.",
    ],
  },
  {
    id: "relay",
    name: "Code Relay",
    icon: Route,
    description: "Pass the editor between teammates to finish one solution.",
    format: "Teams",
    style: "Cooperative",
    rules: [
      "Start with one shared file and a common goal.",
      "Take turns editing while your teammates follow along.",
      "Work together to pass every test before time runs out.",
    ],
  },
  {
    id: "blind",
    name: "Blind Code",
    icon: EyeOff,
    description: "Keep coding as the lines you wrote fade out of sight.",
    format: "Free-for-all",
    style: "Competitive",
    rules: [
      "Read the problem before you start typing.",
      "Earlier lines disappear from view but stay in the program.",
      "Be the first to submit a correct solution with limited visibility.",
    ],
  },
  {
    id: "oracle",
    name: "Output Oracle",
    icon: SquareTerminal,
    description: "Trace a snippet in your head and predict what it prints.",
    format: "Free-for-all",
    style: "Competitive",
    rules: [
      "Read the same snippet as your opponents.",
      "Enter the exact output before the reveal.",
      "The player with the most correct predictions across the rounds wins.",
    ],
  },
  {
    id: "pixel",
    name: "Pixel Perfect",
    icon: PanelsTopLeft,
    description: "Rebuild a reference layout in HTML and CSS against the clock.",
    format: "Free-for-all",
    style: "Competitive",
    rules: [
      "Study the target design and its layout.",
      "Recreate it using HTML and CSS within the time limit.",
      "Aim for the closest visual match to the reference.",
    ],
  },
] as const satisfies readonly GameMode[];

export type Mode = (typeof modes)[number];
export const steps = [
  ["Create a room.", "Choose a game mode and configure your match."],
  ["Invite your friends.", "Share a room code or invitation link."],
  ["Start competing.", "Write code, solve challenges, and earn your victory."],
];

export const questions = [
  [
    `What is ${brandName}?`,
    `${brandName} is a multiplayer programming arena in development. The idea is to turn coding practice into short games you can play with friends. You can explore six planned modes and watch a scripted match here.`,
  ],
  [
    `Can beginners play ${brandName}?`,
    "Beginners are part of the intended audience. For example, Output Oracle will let you practice reading code by predicting what a short program prints. Playable challenges are still in development.",
  ],
  [
    "Can I play privately with friends?",
    "Private rooms are planned. A host will be able to invite friends with a room code or link. The room previews here don’t create a room or connect players.",
  ],
  [
    "What programming languages will be supported?",
    "C++ is the first planned language. The preview shows a C++ example without running it. Support for other languages hasn’t been finalized.",
  ],
  [
    "Do I need to install anything?",
    "You can explore this preview directly in your browser. The plan is for matches to run in the browser too, without a local compiler or editor.",
  ],
  [
    `Is ${brandName} available to play yet?`,
    "Accounts and player profiles are available for local development. This page previews the planned game rules while multiplayer rooms and code execution are still in development.",
  ],
] as const;

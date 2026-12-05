import type { Department } from "./internships";

/**
 * Starting text for a posting, per department. One click fills whatever is still empty; staff then adjust.
 * Every list respects the server's limits (backend internships.schema.ts): lines of at most 200 characters,
 * at most 12 requirements, 10 goals and responsibilities, 8 for who-can-apply and perks, 10 skills.
 */
export interface PostingTemplate {
  title: string;
  summary: string;
  description: string;
  requirements: string[];
  learningGoals: string[];
  responsibilities: string[];
  whoCanApply: string[];
  perks: string[];
  skills: string[];
}

const COMMON_PERKS = [
  "Certificate of completion",
  "Reference letter after a successful internship",
  "Mentoring from an experienced supervisor",
];
const COMMON_WHO = [
  "Students and recent graduates",
  "Career changers who can show a small project or portfolio",
];

const t = (
  title: string,
  summary: string,
  description: string,
  requirements: string[],
  learningGoals: string[],
  responsibilities: string[],
  skills: string[],
  who: string[] = COMMON_WHO,
): PostingTemplate => ({
  title,
  summary,
  description,
  requirements,
  learningGoals,
  responsibilities,
  whoCanApply: who,
  perks: COMMON_PERKS,
  skills,
});

export const POSTING_TEMPLATES: Record<Department, PostingTemplate> = {
  software_web: t(
    "Web Development Intern",
    "Build and improve real web features with a mentor, from first commit to production release.",
    "You will join a small product team and work on real features of our web platforms. You will learn how code moves from an idea to a reviewed, tested and released change, and you will be supervised every week.",
    [
      "Basic HTML, CSS and JavaScript",
      "Interest in React or a similar framework",
      "Comfortable using Git",
      "Willing to ask questions and accept feedback",
    ],
    [
      "Build user interfaces with React and TypeScript",
      "Work with REST APIs",
      "Write tests and use code review",
      "Ship a feature to production",
    ],
    [
      "Build and fix small features under guidance",
      "Write tests for your changes",
      "Take part in weekly demos and code reviews",
    ],
    ["HTML", "CSS", "JavaScript", "React", "Git"],
  ),
  mobile: t(
    "Mobile App Development Intern",
    "Help build and test mobile app features for Android and iOS with an experienced mentor.",
    "You will work on a mobile application used by real people. You will build screens, connect them to the API, test on real devices and learn how apps are released to the stores.",
    [
      "Basic programming knowledge (JavaScript, Kotlin, Java or Swift)",
      "An Android phone or emulator for testing",
      "Interest in React Native or native mobile development",
    ],
    [
      "Build mobile screens and navigation",
      "Connect an app to a REST API",
      "Test on real devices",
      "Prepare an app release",
    ],
    [
      "Build and polish screens from designs",
      "Fix reported bugs",
      "Test features on different phones",
    ],
    ["React Native", "JavaScript", "Android", "REST APIs", "Git"],
  ),
  it_support: t(
    "IT Support and Networking Intern",
    "Learn to support users, set up devices and keep a small network running smoothly.",
    "You will help our team look after computers, accounts and the office network. You will learn how to diagnose problems step by step, document fixes and keep people productive.",
    [
      "Comfortable with Windows and basic computer troubleshooting",
      "Good communication with non-technical people",
      "Patience and attention to detail",
    ],
    [
      "Diagnose and fix common hardware and software problems",
      "Set up and secure user accounts and devices",
      "Understand basic networking (IP, DNS, Wi-Fi)",
      "Write clear support notes",
    ],
    [
      "Answer support requests and record the fix",
      "Set up and check laptops and accounts",
      "Help maintain the network and backups",
    ],
    ["Troubleshooting", "Windows", "Networking", "Customer support"],
  ),
  cyber_awareness: t(
    "Cybersecurity Awareness Intern",
    "Help people and small organisations stay safe online through training and practical checks.",
    "You will help prepare and deliver cybersecurity awareness sessions, run basic security checks and learn the habits that prevent most attacks. No prior security job is needed, only curiosity and care.",
    [
      "Good understanding of how everyday online accounts work",
      "Clear writing and speaking",
      "Interest in protecting people and data",
    ],
    [
      "Recognise phishing and common scams",
      "Apply good password and device hygiene",
      "Run a simple security checklist for a small organisation",
      "Explain security to non-technical people",
    ],
    [
      "Prepare awareness material and short sessions",
      "Run basic security checklists",
      "Record findings and suggest simple fixes",
    ],
    ["Cybersecurity", "Phishing awareness", "Communication", "Risk assessment"],
  ),
  data_bi: t(
    "Data Analysis Intern",
    "Turn raw data into clear charts and insights that help real decisions.",
    "You will clean data, build dashboards and explain what the numbers mean to the people who need them. You will work with spreadsheets first and learn tools such as SQL and Python as you grow.",
    [
      "Comfortable with spreadsheets (Excel or Google Sheets)",
      "Basic statistics",
      "Curiosity and care with numbers",
    ],
    [
      "Clean and organise data",
      "Write SQL queries",
      "Build clear charts and dashboards",
      "Present findings simply",
    ],
    [
      "Clean and check datasets",
      "Build weekly reports and dashboards",
      "Present what you found to the team",
    ],
    ["Excel", "SQL", "Data visualisation", "Statistics", "Python"],
  ),
  design: t(
    "UI/UX and Graphic Design Intern",
    "Design screens and visuals that are clear, accessible and beautiful, and test them with real users.",
    "You will design interfaces and graphics for our products, share them with the team and improve them from feedback. You will build a portfolio of real work.",
    [
      "A small portfolio or sample work (any tool)",
      "Basic knowledge of Figma, Canva or similar",
      "Eye for detail and openness to feedback",
    ],
    [
      "Design user flows and screens in Figma",
      "Apply colour, type and spacing consistently",
      "Test designs with real users",
      "Hand designs to developers",
    ],
    [
      "Design screens and social graphics",
      "Improve designs from feedback",
      "Prepare assets for developers",
    ],
    ["Figma", "UI design", "UX research", "Graphic design"],
  ),
  marketing_content: t(
    "Digital Marketing and Content Intern",
    "Plan, write and publish content that grows an audience, and learn what the numbers say.",
    "You will help plan a content calendar, write posts, edit short videos and watch the results. You will learn how a small organisation reaches people online.",
    [
      "Good writing in English and Kinyarwanda or French",
      "Active on social media",
      "Creativity and reliability with deadlines",
    ],
    [
      "Plan and schedule content",
      "Write clear, engaging copy",
      "Use basic analytics to improve results",
      "Edit simple images and videos",
    ],
    [
      "Write and publish weekly posts",
      "Reply to messages and comments politely",
      "Report weekly results",
    ],
    ["Content writing", "Social media", "Canva", "Analytics"],
  ),
  business_admin: t(
    "Business Administration and Customer Relations Intern",
    "Support daily operations and learn to look after customers well.",
    "You will help with scheduling, records, customer messages and reports. You will learn how a business stays organised and how good service builds trust.",
    [
      "Good communication and politeness",
      "Comfortable with Word and Excel or Google Docs and Sheets",
      "Well organised and reliable",
    ],
    [
      "Organise records and schedules",
      "Handle customer questions professionally",
      "Prepare simple reports",
      "Work well in a team",
    ],
    ["Answer customer messages and calls", "Keep records up to date", "Prepare weekly summaries"],
    ["Customer service", "Communication", "Excel", "Organisation"],
  ),
  project_ops: t(
    "Project Management and Operations Intern",
    "Help teams plan work, track progress and finish what they start.",
    "You will support project managers with plans, meeting notes and progress tracking. You will learn how to break big goals into tasks and keep everyone informed.",
    [
      "Strong organisation and clear writing",
      "Comfortable with spreadsheets and online tools",
      "Calm when plans change",
    ],
    [
      "Break work into tasks and milestones",
      "Track progress and risks",
      "Write meeting notes and action lists",
      "Use a project tool such as Trello or Asana",
    ],
    [
      "Update the task board and status reports",
      "Take notes and follow up on actions",
      "Help prepare plans and schedules",
    ],
    ["Project planning", "Communication", "Trello", "Reporting"],
  ),
  research_education: t(
    "Research and Digital Education Intern",
    "Help research, design and improve digital learning for young people.",
    "You will help gather information, prepare learning material and test it with learners. You will learn how good lessons are designed and how to tell whether they work.",
    [
      "Good reading and writing",
      "Interest in teaching, learning or research",
      "Careful with sources and facts",
    ],
    [
      "Find and check reliable sources",
      "Design short, clear lessons",
      "Collect feedback from learners",
      "Write up findings simply",
    ],
    [
      "Research topics and summarise findings",
      "Prepare and review lesson content",
      "Collect and summarise learner feedback",
    ],
    ["Research", "Lesson design", "Writing", "Presentation"],
  ),
};

/** True when every field a template could fill is still empty (so it is safe to say "start from a template"). */
export const isBlank = (values: Record<string, string>, keys: string[]): boolean =>
  keys.every((k) => (values[k] ?? "").trim() === "");

/** `today + days` as a YYYY-MM-DD value for a date input. */
export function dayFromNow(days: number, from: Date = new Date()): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

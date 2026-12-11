import {
  Code2,
  Globe,
  Smartphone,
  Server,
  BarChart3,
  Megaphone,
  ShieldCheck,
  GraduationCap,
  Briefcase,
  Building2,
  School,
  Landmark,
  HeartPulse,
  Sprout,
  HandHeart,
  Store,
  type LucideIcon,
} from "lucide-react";

export const nav = [
  { to: "/about", label: "About" },
  { to: "/services", label: "Services" },
  { to: "/sectors", label: "Sectors" },
  { to: "/academy", label: "Academy" },
  { to: "/courses", label: "Courses" },
  { to: "/internships", label: "Internships" },
  { to: "/corporate", label: "Corporate" },
  { to: "/portfolio", label: "Portfolio" },
  { to: "/careers", label: "Careers" },
] as const;

export const pillars = [
  {
    icon: Code2,
    title: "Technology Solutions",
    text: "Software, websites, mobile apps, IT infrastructure and digital services.",
    to: "/services",
  },
  {
    icon: GraduationCap,
    title: "MDL Digital Academy",
    text: "Flexible, practical courses from computer basics to advanced technology.",
    to: "/academy",
  },
  {
    icon: Briefcase,
    title: "Internships",
    text: "Supervised academic and professional internships with real projects.",
    to: "/internships",
  },
  {
    icon: Building2,
    title: "Corporate & Institutional",
    text: "Tailored technology training and solutions for organizations.",
    to: "/corporate",
  },
] as const;

/**
 * One status per offer (Sprint 7, G3). This is the only place a status is decided; the pages only render it.
 * "open" = people can use it today, "pilot" = invitation-only trial, "soon" = planned, not running.
 * Until the founders confirm the final labels (F11), everything is "soon" except the two published courses
 * and the internship postings (which show their own Open now / Closed state from the API).
 */
export type OfferStatus = "open" | "pilot" | "soon";
export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  open: "Open now",
  pilot: "Pilot",
  soon: "Coming soon",
};
export const OFFER_STATUSES = Object.keys(OFFER_STATUS_LABEL) as OfferStatus[];

export type Service = { icon: LucideIcon; title: string; items: string[]; status: OfferStatus };
export const services: Service[] = [
  {
    icon: Code2,
    title: "Software Development",
    items: [
      "Custom business systems",
      "School & institution management systems",
      "Inventory, POS and HR systems",
      "API development and integrations",
    ],
    status: "soon",
  },
  {
    icon: Globe,
    title: "Website Development",
    items: [
      "Corporate websites",
      "E-commerce stores",
      "Web portals and dashboards",
      "Maintenance and hosting support",
    ],
    status: "soon",
  },
  {
    icon: Smartphone,
    title: "Mobile App Development",
    items: [
      "Android and iOS apps",
      "Cross-platform apps",
      "App UI/UX design",
      "Publishing and support",
    ],
    status: "soon",
  },
  {
    icon: Server,
    title: "IT Support & Infrastructure",
    items: [
      "Network installation",
      "Hardware and software support",
      "Email and cloud setup",
      "Preventive maintenance",
    ],
    status: "soon",
  },
  {
    icon: BarChart3,
    title: "Data & Business Intelligence",
    items: [
      "Data collection tools",
      "Dashboards and reports",
      "Data cleaning and analysis",
      "Excel and Power BI solutions",
    ],
    status: "soon",
  },
  {
    icon: Megaphone,
    title: "Digital Marketing & Creative",
    items: [
      "Brand identity and graphics",
      "Social media management",
      "SEO and online visibility",
      "Video and multimedia",
    ],
    status: "soon",
  },
  {
    icon: ShieldCheck,
    title: "Cybersecurity & Digital Safety",
    items: [
      "Cybersecurity awareness and safe-practice training",
      "Data protection guidance",
      "Backup and recovery planning",
    ],
    status: "soon",
  },
];

export type Sector = { icon: LucideIcon; title: string; text: string; status: OfferStatus };
export const sectors: Sector[] = [
  {
    icon: School,
    title: "Schools & Education",
    text: "Management systems, e-learning, ICT labs and teacher digital skills for schools, TVETs and universities.",
    status: "soon",
  },
  {
    icon: Store,
    title: "Businesses & SMEs",
    text: "Sales, inventory, accounting and online presence tools that simplify daily work.",
    status: "soon",
  },
  {
    icon: Landmark,
    title: "Government Institutions",
    text: "Digital service delivery, records management and staff capacity building.",
    status: "soon",
  },
  {
    icon: HeartPulse,
    title: "Healthcare",
    text: "Patient records, appointment systems and health data reporting.",
    status: "soon",
  },
  {
    icon: Sprout,
    title: "Agriculture",
    text: "Farmer registries, cooperative management and market information tools.",
    status: "soon",
  },
  {
    icon: HandHeart,
    title: "NGOs & Development",
    text: "Monitoring & evaluation tools, beneficiary databases and impact dashboards.",
    status: "soon",
  },
];

export type CourseOffer = { name: string; status: OfferStatus };
export type CourseCategory = { title: string; courses: CourseOffer[] };

/** The courses that are published in the Academy today (backend/content/academy.json). */
const PUBLISHED_COURSES: ReadonlySet<string> = new Set([
  "Introduction to Computers",
  "Internet and Email",
  "Office and productivity",
  "Web development basics",
]);
const offer = (name: string): CourseOffer => ({
  name,
  status: PUBLISHED_COURSES.has(name) ? "open" : "soon",
});

export const courseCategories: CourseCategory[] = [
  {
    title: "Computer Fundamentals",
    courses: ["Introduction to Computers", "Typing & File Management", "Internet and Email"].map(
      offer,
    ),
  },
  {
    title: "Office Productivity",
    courses: [
      "Office and productivity",
      "Microsoft Word",
      "Microsoft Excel",
      "PowerPoint & Presentations",
    ].map(offer),
  },
  { title: "Programming", courses: ["Python", "JavaScript", "Java", "C / C++"].map(offer) },
  {
    title: "Web & Mobile Development",
    courses: [
      "Web development basics",
      "HTML, CSS & JavaScript",
      "React",
      "Mobile App Development",
    ].map(offer),
  },
  {
    title: "Design & Multimedia",
    courses: ["Graphic Design", "UI/UX Design", "Video Editing"].map(offer),
  },
  {
    title: "Data & Analytics",
    courses: ["Excel for Data Analysis", "Power BI", "Data Analysis with Python"].map(offer),
  },
  {
    title: "Business & Digital Skills",
    courses: ["Digital Marketing", "Entrepreneurship & ICT", "Online Business"].map(offer),
  },
  {
    title: "Advanced Technology",
    courses: [
      "Cybersecurity Basics",
      "Cloud Computing",
      "Artificial Intelligence Introduction",
    ].map(offer),
  },
];
export const allCourses: CourseOffer[] = courseCategories.flatMap((c) => c.courses);
/** Courses that are planned but not running: the Academy page lists them under "Coming soon". */
export const plannedCourses: string[] = allCourses
  .filter((c) => c.status !== "open")
  .map((c) => c.name);

export const departments = [
  "Software Development",
  "Web Development",
  "Mobile Development",
  "IT Support & Networking",
  "Data & Analytics",
  "Graphic Design & Multimedia",
  "Digital Marketing",
  "Cybersecurity",
  "Training & Education",
  "Administration & Customer Service",
];

/**
 * Illustrative examples of what MDL can build. None of these is a delivered project and none names a client
 * (Sprint 7, G1). Real, consented case studies replace them in B5.
 */
export const EXAMPLE_LABEL = "Illustrative example, not a delivered project";
export const portfolioCopy = {
  metaTitle: "Examples of what we can build | Minds Digital Legacy",
  description:
    "Illustrative examples of the systems, websites and training programs MDL can build. They are examples only, not past client work.",
  eyebrow: "Examples",
  title: "Examples of what we can build",
  text: "Illustrative examples of the kind of solutions and programs we can build across sectors. Real case studies will appear here once clients have agreed to share them.",
} as const;
/**
 * Real case studies (Sprint 9, B5). Shown only when staff have published one with the client's consent on record;
 * until then the page says so plainly and keeps the illustrative examples below.
 */
export const caseStudyCopy = {
  title: "Case studies",
  empty: "Case studies coming soon. We will show real work here once clients agree to share it.",
  examplesTitle: "Examples of what we can build",
  evidenceLabel: "See the evidence",
} as const;
export const projects = [
  {
    title: "School Management System",
    sector: "Education",
    text: "Student records, fees, results and parent communication in one platform.",
  },
  {
    title: "Retail POS & Inventory",
    sector: "SMEs",
    text: "Point of sale with stock tracking and daily sales reports.",
  },
  {
    title: "Cooperative Member Registry",
    sector: "Agriculture",
    text: "Digital member records and contribution tracking for farmer cooperatives.",
  },
  {
    title: "NGO Impact Dashboard",
    sector: "NGOs",
    text: "Real-time monitoring of program indicators across districts.",
  },
  {
    title: "Clinic Appointment App",
    sector: "Healthcare",
    text: "Online booking and patient reminders for a private clinic.",
  },
  {
    title: "Corporate Excel Training",
    sector: "Corporate",
    text: "Hands-on data skills program for finance and admin staff.",
  },
];

/**
 * The corporate page checklist (Sprint 7, G2). "on_request" = we will discuss it with you, nothing is promised
 * as a standard package. "soon" = does not exist yet. Nothing is "soon" any more: certificates (L4) and
 * management reports (B7) shipped, and both are set up by staff for an organisation on request.
 */
export type CorporateOffer = { text: string; availability: "on_request" | "soon" };
export const corporateOffers: CorporateOffer[] = [
  { text: "Needs assessment before training", availability: "on_request" },
  { text: "Programs tailored to your sector", availability: "on_request" },
  { text: "On-site, online or hybrid delivery", availability: "on_request" },
  { text: "Post-training support", availability: "on_request" },
  { text: "Certificates of completion", availability: "on_request" },
  { text: "Progress reports for management", availability: "on_request" },
];

/** The line under the services list: specialist work is never done by MDL itself (proposal s4.1B). */
export const SPECIALIST_NOTE =
  "Specialist work, such as security testing, is done by qualified partners or declined.";

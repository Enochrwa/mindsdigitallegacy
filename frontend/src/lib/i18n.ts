/**
 * Minimal i18n (Sprint 10, M5). No library, to stay inside the bundle budget. English is the source: the Kinyarwanda
 * table must have exactly the same keys, which the compiler and a test both enforce. The locale is a display
 * preference kept in this browser only; it is not personal data and is never sent to the server.
 */
export const LOCALES = ["en", "rw"] as const;
export type Locale = (typeof LOCALES)[number];
export const LOCALE_KEY = "mdl.locale";
export const LOCALE_LABEL: Record<Locale, string> = { en: "English", rw: "Kinyarwanda" };

/**
 * Who checked the Kinyarwanda. While this is null the site tells readers the translation is an unreviewed draft
 * and that the English text is the reference. Set it to the reviewer's name once a native speaker has checked
 * every string below, and the notice goes away.
 */
export const RW_REVIEWED_BY: string | null = null;

const en = {
  "nav.about": "About",
  "nav.services": "Services",
  "nav.sectors": "Sectors",
  "nav.academy": "Academy",
  "nav.courses": "Courses",
  "nav.internships": "Internships",
  "nav.corporate": "Corporate",
  "nav.portfolio": "Portfolio",
  "nav.careers": "Careers",
  "nav.contactUs": "Contact us",
  "lang.label": "Language",
  "lang.notice":
    "This Kinyarwanda is a draft that a native speaker has not yet reviewed. The English text is the reference.",
  "home.eyebrow": "Technology, training and internships",
  "home.title": "Empowering Digital Skills, Simplifying Your Daily Work.",
  "home.lead":
    "Minds Digital Legacy is a multi-sector technology company delivering digital solutions, practical training and professional development across Rwanda and beyond.",
  "home.ctaLearn": "Start learning free",
  "home.ctaService": "Request a service",
  "home.whatEyebrow": "What we do",
  "home.whatTitle": "Four pillars, one digital partner",
  "courses.eyebrow": "MDL Digital Academy",
  "courses.title": "Courses",
  "courses.text":
    "Start with the basics or pick up a new skill. Read at your own pace, on any phone.",
  "courses.topic": "Topic",
  "courses.allTopics": "All topics",
  "courses.level": "Level",
  "courses.allLevels": "All levels",
  "courses.loading": "Loading courses…",
  "courses.empty": "No courses match these filters yet. More are on the way.",
  "register.title": "Create your account",
  "register.text": "Free learning starts with a verified account.",
  "register.name": "Full name",
  "register.email": "Email",
  "register.password": "Password",
  "register.age": "Age group",
  "register.guardianEmail": "Parent or guardian email",
  "register.referral": "Friend's invite code (optional)",
  "register.submit": "Create account",
  "register.submitting": "Creating…",
  "privacy.summaryTitle": "In short",
  "privacy.summary":
    "We collect only what we need to answer you or give you an account. We do not sell your data. You can ask to see, correct, export or delete it by writing to {email}. The full notice below, in English, is the text that applies.",
} as const;

export type MessageKey = keyof typeof en;

/** Draft Kinyarwanda. Every string needs checking by a native speaker (see RW_REVIEWED_BY). */
const rw: Record<MessageKey, string> = {
  "nav.about": "Abo turi bo",
  "nav.services": "Serivisi",
  "nav.sectors": "Inzego dukoramo",
  "nav.academy": "Ishuri ry'ikoranabuhanga",
  "nav.courses": "Amasomo",
  "nav.internships": "Kwimenyereza umwuga",
  "nav.corporate": "Ibigo n'imiryango",
  "nav.portfolio": "Ibyo twakoze",
  "nav.careers": "Akazi",
  "nav.contactUs": "Twandikire",
  "lang.label": "Ururimi",
  "lang.notice":
    "Iri Kinyarwanda ni inyandiko y'agateganyo itarasuzumwa n'umuvugizi kavukire. Inyandiko y'Icyongereza ni yo ifatwa nk'indangagaciro. (This Kinyarwanda is an unreviewed draft; the English text is the reference.)",
  "home.eyebrow": "Ikoranabuhanga, amahugurwa no kwimenyereza umwuga",
  "home.title": "Dushyigikira ubumenyi bw'ikoranabuhanga, tukorohereza akazi kawe ka buri munsi.",
  "home.lead":
    "Minds Digital Legacy ni ikigo gikora mu nzego nyinshi, gitanga ibisubizo by'ikoranabuhanga, amahugurwa afatika no guteza imbere umwuga mu Rwanda no hanze yarwo.",
  "home.ctaLearn": "Tangira kwiga ku buntu",
  "home.ctaService": "Saba serivisi",
  "home.whatEyebrow": "Icyo dukora",
  "home.whatTitle": "Inkingi enye, umufatanyabikorwa umwe mu ikoranabuhanga",
  "courses.eyebrow": "MDL Digital Academy",
  "courses.title": "Amasomo",
  "courses.text":
    "Tangirira ku by'ibanze cyangwa wige ubumenyi bushya. Wige ku muvuduko wawe, kuri telefone iyo ari yo yose.",
  "courses.topic": "Ingingo",
  "courses.allTopics": "Ingingo zose",
  "courses.level": "Urwego",
  "courses.allLevels": "Inzego zose",
  "courses.loading": "Amasomo ari gutegurwa…",
  "courses.empty": "Nta masomo ahuye n'ibyo wahisemo kugeza ubu. Andi ari mu nzira.",
  "register.title": "Fungura konti yawe",
  "register.text": "Kwiga ku buntu bitangirana na konti yemejwe.",
  "register.name": "Amazina yose",
  "register.email": "Imeri",
  "register.password": "Ijambobanga",
  "register.age": "Icyiciro cy'imyaka",
  "register.guardianEmail": "Imeri y'umubyeyi cyangwa umurezi",
  "register.referral": "Kode y'inshuti yagutumiye (si itegeko)",
  "register.submit": "Fungura konti",
  "register.submitting": "Biri gukorwa…",
  "privacy.summaryTitle": "Mu magambo make",
  "privacy.summary":
    "Dukusanya gusa amakuru dukeneye kugira ngo tugusubize cyangwa tuguhe konti. Ntitugurisha amakuru yawe. Ushobora kudusaba kuyareba, kuyakosora, kuyakuramo cyangwa kuyasiba wandikira {email}. Inyandiko yuzuye iri hasi, mu Cyongereza, ni yo ifite agaciro.",
};

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = { en, rw };

/** Fills {name} placeholders. A placeholder with no value is left visible rather than hidden. */
export function translate(
  locale: Locale,
  key: MessageKey,
  vars: Record<string, string> = {},
): string {
  const text = MESSAGES[locale][key] || MESSAGES.en[key];
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => vars[name] ?? whole);
}

/** Only a known locale is ever accepted from storage or the address bar. */
export function resolveLocale(value: string | null | undefined): Locale | null {
  return (LOCALES as readonly string[]).includes(value ?? "") ? (value as Locale) : null;
}

/** The notice shows for Kinyarwanda until a named reviewer is recorded. */
export const needsReviewNotice = (locale: Locale): boolean =>
  locale === "rw" && RW_REVIEWED_BY === null;

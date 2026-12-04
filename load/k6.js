// Load test of the three paths the pilot depends on: registration, reading a lesson, referral visits.
// Run against STAGING or a local dev server only, never production: it creates accounts and sends mail
// unless the target uses EMAIL_PROVIDER=log. See docs/17-operations.md section 6.
//
//   k6 run -e API=http://127.0.0.1:4000 load/k6.js
import http from "k6/http";
import { check } from "k6";

const API = (__ENV.API || "http://127.0.0.1:4000") + "/api/v1";
const ORIGIN = __ENV.ORIGIN || "http://127.0.0.1:3000";
const DURATION = __ENV.DURATION || "2m";
const COURSE = __ENV.COURSE || "introduction-to-computers";
const LESSON = __ENV.LESSON || "what-is-a-computer";
const REFERRAL = __ENV.REFERRAL || "ABCDEFGH";

const steady = (exec, rate, timeUnit, preAllocatedVUs) => ({
  executor: "constant-arrival-rate",
  exec,
  rate,
  timeUnit,
  duration: DURATION,
  preAllocatedVUs,
  maxVUs: preAllocatedVUs * 4,
});

export const options = {
  scenarios: {
    lesson: steady("lesson", Number(__ENV.LESSON_RATE || 20), "1s", 20),
    register: steady("register", Number(__ENV.REGISTER_RATE || 2), "1s", 10),
    // The visit endpoint allows 60 a minute for one address, and the test runs from one address.
    referral: steady("referral", 45, "1m", 2),
  },
  // Starting budgets. Tighten them once a staging run shows what the real host does.
  thresholds: {
    checks: ["rate>0.99"],
    http_req_failed: ["rate<0.01"],
    "http_req_duration{scenario:lesson}": ["p(95)<500"],
    // Registration hashes a password on purpose, which is slow.
    "http_req_duration{scenario:register}": ["p(95)<1500"],
    "http_req_duration{scenario:referral}": ["p(95)<500"],
    dropped_iterations: ["count<10"],
  },
};

const json = { headers: { "Content-Type": "application/json", Origin: ORIGIN } };

export function setup() {
  if (/onrender\.com|vercel\.app/.test(API) && __ENV.CONFIRM_STAGING !== "yes") {
    throw new Error("This looks like a hosted server. Pass -e CONFIRM_STAGING=yes if it is staging.");
  }
}

export function lesson() {
  const res = http.get(`${API}/courses/${COURSE}/lessons/${LESSON}`);
  check(res, { "lesson 200": (r) => r.status === 200 });
}

export function register() {
  const id = `${Date.now().toString(36)}${__VU}x${__ITER}`;
  const res = http.post(
    `${API}/auth/register`,
    JSON.stringify({
      email: `load-${id}@example.com`,
      password: `river stone lantern ${id}`,
      displayName: "Load Test",
      username: `load_${id}`.slice(0, 30),
      country: "RW",
      categories: ["learner"],
      ageBracket: "16_plus",
      consent: true,
      privacyNoticeVersion: "2026-11",
    }),
    json,
  );
  check(res, { "register 202": (r) => r.status === 202 });
}

export function referral() {
  const res = http.post(`${API}/referrals/visit`, JSON.stringify({ code: REFERRAL }), json);
  check(res, { "visit accepted": (r) => r.status >= 200 && r.status < 300 });
}

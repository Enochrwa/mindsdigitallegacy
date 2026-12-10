import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CONTACT, DOMAIN, MAILBOXES, footerContact } from "./company";

describe("official mailboxes", () => {
  it("all live on the official domain", () => {
    for (const address of Object.values(MAILBOXES))
      expect(address.endsWith(`@${DOMAIN}`)).toBe(true);
  });

  it("show the general address in the footer", () => {
    expect(CONTACT.email).toBe(MAILBOXES.info);
    expect(footerContact()).toBe(`Kigali, Rwanda · ${MAILBOXES.info}`);
  });

  it("security.txt names the security mailbox and has not expired", () => {
    const txt = readFileSync(resolve(__dirname, "../../public/.well-known/security.txt"), "utf8");
    expect(txt).toContain(`Contact: mailto:${MAILBOXES.security}`);
    expect(txt).toContain(`Canonical: https://${DOMAIN}/.well-known/security.txt`);
    const expires = /^Expires: (.+)$/m.exec(txt)?.[1];
    expect(expires && Date.parse(expires) > Date.now()).toBe(true);
  });
});

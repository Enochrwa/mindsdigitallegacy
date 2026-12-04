/**
 * Zod 4 compiles validators with `new Function` when it can, and probes for that on first use. Our Content
 * Security Policy forbids eval, so the probe is reported as a violation on every page. Switch it off.
 * Import this before any module that builds a schema.
 */
import { z } from "zod";

z.config({ jitless: true });

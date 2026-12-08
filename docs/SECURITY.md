# Security Architecture (`docs/SECURITY.md`)

See root [SECURITY.md](../SECURITY.md) for the complete threat model and disclaimer.

## Verification Coverage

- `tests/integration/headers.test.ts`: Asserts exact match between `helmet` response headers (`Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`) and `public/_headers`.
- `tests/unit/inventory.test.ts`: Verifies CSV formula neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`, leading whitespace).
- `tests/unit/advisor.test.ts`: Verifies delimiter neutralization, prompt-injection heuristic blocking, clinical-dosing rejection, and unverified numeric rejection.
- `tests/unit/securityHardening.test.ts`: Verifies leading-whitespace/newline CSV sanitization, prototype-key stock aggregation safety, full `AdvisorOutput` clinical/numeric/route validation, bounded `2000`-entry audit retention, future consumption rejection, and expired PO receipt rejection.
- `tests/unit/auth.test.ts` & `tests/integration/api.test.ts`: Verifies `403 FORBIDDEN` on cross-facility and auditor mutation attempts.

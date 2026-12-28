-- Preserve previously initialized principal-only payments. Allow the grossed-up local test quote.
ALTER TABLE "PaystackSandboxIntent"
DROP CONSTRAINT "PaystackSandboxIntent_amountKobo_check",
ADD CONSTRAINT "PaystackSandboxIntent_amountKobo_check" CHECK (
 "amountKobo" = "amountNaira"*100 OR
 "amountKobo" = CASE WHEN CEIL("amountNaira"*100000/985.0) < 250000
 THEN CEIL("amountNaira"*100000/985.0)
 ELSE LEAST("amountNaira"*100+200000,CEIL(("amountNaira"*100+10000)*1000/985.0)) END
);

#!/usr/bin/env node
/**
 * Affiliate payouts for the operator (PRD.md AFF-5). Run on your own machine,
 * never deployed. The app keeps no bank details: you contact the affiliate at
 * the email of their account, transfer the money yourself, then mark the
 * request paid here.
 *
 *   node scripts/affiliate-payouts.mjs                 list open payout requests
 *   node scripts/affiliate-payouts.mjs paid <code>     mark every open request of that code as paid
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the process
 * environment, or else from .env.hosted (the hosted project). Pass
 * --env-file=<file> to read another file, for example a local test stack.
 * The key is never printed.
 */
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const envArg = args.find((arg) => arg.startsWith("--env-file="));
const envFile = envArg ? envArg.slice("--env-file=".length) : ".env.hosted";
const [command, code] = args.filter((arg) => !arg.startsWith("--"));

if (!process.env.SUPABASE_SERVICE_ROLE_KEY && existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!url || !key) {
  console.error(`NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are needed (looked in ${envFile}).`);
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const rupiah = (amount) => `Rp ${new Intl.NumberFormat("id-ID").format(amount)}`;

async function openRequests() {
  const { data, error } = await admin
    .from("affiliate_commissions")
    .select("amount, requested_at, affiliates!inner(id, code, user_id)")
    .eq("status", "requested")
    .order("requested_at", { ascending: true });

  if (error) {
    throw new Error(`Reading payout requests failed: ${error.message}`);
  }

  const byCode = new Map();

  for (const row of data ?? []) {
    const entry = byCode.get(row.affiliates.code) ?? {
      code: row.affiliates.code,
      userId: row.affiliates.user_id,
      total: 0,
      count: 0,
      since: row.requested_at,
    };
    entry.total += row.amount;
    entry.count += 1;
    byCode.set(entry.code, entry);
  }

  return [...byCode.values()];
}

async function list() {
  const requests = await openRequests();

  if (requests.length === 0) {
    console.log("No open payout requests.");
    return;
  }

  for (const request of requests) {
    const { data, error } = await admin.auth.admin.getUserById(request.userId);
    const email = error ? "(email not readable)" : (data.user?.email ?? "(no email)");

    console.log(
      `${request.code}  ${rupiah(request.total)}  ${request.count} commission(s)  asked ${request.since.slice(0, 10)}  ${email}`,
    );
  }
}

async function markPaid(affiliateCode) {
  if (!/^[a-hjkmnp-z2-9]{8}$/.test(affiliateCode ?? "")) {
    console.error("Give the affiliate's 8 character code: node scripts/affiliate-payouts.mjs paid <code>");
    process.exit(1);
  }

  const { data: affiliate, error } = await admin.from("affiliates").select("id").eq("code", affiliateCode).maybeSingle();

  if (error || !affiliate) {
    console.error("No affiliate with that code.");
    process.exit(1);
  }

  const { data, error: updateError } = await admin
    .from("affiliate_commissions")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("affiliate_id", affiliate.id)
    .eq("status", "requested")
    .select("amount");

  if (updateError) {
    throw new Error(`Marking the payout paid failed: ${updateError.message}`);
  }

  const total = (data ?? []).reduce((sum, row) => sum + row.amount, 0);
  console.log(
    data?.length ? `Marked ${data.length} commission(s), ${rupiah(total)}, as paid.` : "That code has no open payout request.",
  );
}

if (command === undefined || command === "list") {
  await list();
} else if (command === "paid") {
  await markPaid(code);
} else {
  console.error("Unknown command. Use: list, or paid <code>.");
  process.exit(1);
}

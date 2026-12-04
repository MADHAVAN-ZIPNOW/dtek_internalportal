import { z } from "zod";
import { route } from "@/lib/api";
import { MAX_CSV_BYTES } from "@/lib/finance/bank-csv";
import { importStatement, previewImport } from "@/server/services/finance/bank";

/** commit=false returns a preview and writes nothing; commit=true imports the valid, non-duplicate lines. The CSV text is parsed on the server both times. */
const schema = z.object({ accountId: z.string().min(1), csv: z.string().min(1, "Choose a CSV file").max(MAX_CSV_BYTES * 2), commit: z.boolean().default(false) });
export const POST = route({ need: "finance.manage", body: schema }, async ({ user, body }) => (body.commit ? importStatement(user, body.accountId, body.csv) : previewImport(body.accountId, body.csv)));

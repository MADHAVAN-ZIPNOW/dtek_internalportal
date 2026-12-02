"use client";
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { Button, Card, CardHeader, Modal, PageHeader } from "@/components/ui";
import { MyWorkTable } from "./work-tables";
import { RaiseForm } from "./work-item";

export const HR_CATEGORIES = ["HR", "PAYROLL", "BENEFITS", "REIMBURSEMENT", "TRAVEL", "GENERAL"];
const LIST = "/api/hr-requests";

export function HrRequestsPage() {
  const [raising, setRaising] = React.useState(false);
  const qc = useQueryClient();
  const raiseBtn = <Button onClick={() => setRaising(true)}><Plus className="h-4 w-4" aria-hidden />New request</Button>;
  return (
    <div>
      <PageHeader title="HR requests" subtitle="Raise payroll, benefits, reimbursement, travel and general HR requests and follow them to resolution." actions={raiseBtn} />
      <MyWorkTable listUrl={LIST} categories={HR_CATEGORIES} noun="request" emptyAction={raiseBtn} />
      <Modal open={raising} onClose={() => setRaising(false)} title="Raise an HR request" wide>
        <RaiseForm endpoint={LIST} categories={HR_CATEGORIES} submitLabel="Submit request" onDone={() => { setRaising(false); qc.invalidateQueries({ queryKey: [LIST] }); }} />
      </Modal>
      <Card className="mt-6">
        <CardHeader title="How response times work" subtitle="Every request gets a target date based on its priority." />
        <div className="grid gap-3 p-5 text-sm sm:grid-cols-4">
          {[["Urgent", "1 day"], ["High", "2 days"], ["Medium", "3 days"], ["Low", "5 days"]].map(([p, d]) => (
            <div key={p} className="rounded-xl bg-surface2/60 p-3"><p className="text-muted">{p}</p><p className="text-lg font-semibold">{d}</p></div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/* Demo data for Nexora Technologies: 52 employees, managers, leave, tickets, documents, announcements, payslips, assets and more.
   Run: npm run db:seed   (safe to run again: it clears the demo tables first). */
import { PrismaClient, type RoleKey, type Priority, type WorkStatus, type RequestStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ROLE_PERMISSIONS, PERMISSIONS, ROLE_LABEL } from "../lib/rbac";

const db = new PrismaClient();
let seedN = 42;
const rnd = () => ((seedN = (seedN * 1664525 + 1013904223) % 4294967296) / 4294967296);   // deterministic
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)]!;
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const day = (offset: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
const at = (d: Date, h: number, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
const PASSWORD = "Nexora@2026";

const DEPTS = [["Engineering", "ENG"], ["Product", "PRD"], ["Design", "DSN"], ["Human Resources", "HR"], ["Finance", "FIN"], ["Sales", "SAL"], ["Operations", "OPS"], ["IT", "IT"]] as const;
const DESIGNATIONS: [string, number][] = [["Associate Engineer", 1], ["Software Engineer", 2], ["Senior Software Engineer", 3], ["Staff Engineer", 4], ["Engineering Manager", 5], ["Product Manager", 4], ["Associate Product Manager", 2], ["Product Designer", 3], ["Senior Designer", 4], ["HR Business Partner", 4], ["HR Executive", 2], ["Talent Acquisition Lead", 4], ["Finance Analyst", 2], ["Senior Accountant", 3], ["Finance Manager", 5], ["Account Executive", 2], ["Sales Manager", 5], ["Business Development Lead", 4], ["Operations Executive", 2], ["Operations Manager", 5], ["IT Support Engineer", 2], ["Systems Administrator", 3], ["IT Manager", 5], ["Head of Engineering", 6], ["Chief People Officer", 7]];
const LOCATIONS = [["Chennai HQ", "Chennai", "Tidel Park, Taramani, Chennai 600113"], ["Bengaluru Hub", "Bengaluru", "Embassy Tech Village, Outer Ring Road, Bengaluru 560103"], ["Hyderabad Centre", "Hyderabad", "Raheja Mindspace, HITEC City, Hyderabad 500081"]] as const;

// [first, last, dept, designation, location, managerIndex(or -1), role]
type P = [string, string, string, string, string, number, RoleKey];
const PEOPLE: P[] = [
  ["Rahul", "Nair", "Engineering", "Head of Engineering", "Chennai HQ", -1, "MANAGER"],                         // 0
  ["Arjun", "Krishnan", "Engineering", "Engineering Manager", "Chennai HQ", 0, "MANAGER"],                      // 1
  ["Divya", "Subramanian", "Engineering", "Engineering Manager", "Bengaluru Hub", 0, "MANAGER"],                // 2
  ["Kavya", "Menon", "Human Resources", "HR Business Partner", "Chennai HQ", 3, "HR_ADMIN"],                    // 3 (reports to CPO below; fixed after)
  ["Meera", "Iyer", "Human Resources", "Chief People Officer", "Chennai HQ", -1, "HR_ADMIN"],                   // 4
  ["Vikram", "Shetty", "IT", "IT Manager", "Bengaluru Hub", -1, "IT_ADMIN"],                                    // 5
  ["Priya", "Raman", "Engineering", "Software Engineer", "Chennai HQ", 1, "EMPLOYEE"],                          // 6
  ["Karthik", "Venkatesh", "Engineering", "Senior Software Engineer", "Chennai HQ", 1, "EMPLOYEE"],             // 7
  ["Ananya", "Reddy", "Engineering", "Software Engineer", "Hyderabad Centre", 2, "EMPLOYEE"],                   // 8
  ["Siddharth", "Rao", "Engineering", "Staff Engineer", "Bengaluru Hub", 2, "EMPLOYEE"],                        // 9
  ["Lakshmi", "Narayanan", "Engineering", "Associate Engineer", "Chennai HQ", 1, "EMPLOYEE"],                  // 10
  ["Rohan", "Gupta", "Engineering", "Software Engineer", "Bengaluru Hub", 2, "EMPLOYEE"],                       // 11
  ["Sneha", "Pillai", "Engineering", "Senior Software Engineer", "Chennai HQ", 1, "EMPLOYEE"],                  // 12
  ["Aditya", "Kulkarni", "Engineering", "Software Engineer", "Hyderabad Centre", 2, "EMPLOYEE"],                // 13
  ["Nandini", "Balaji", "Engineering", "Associate Engineer", "Chennai HQ", 1, "EMPLOYEE"],                      // 14
  ["Harish", "Gopal", "Engineering", "Software Engineer", "Chennai HQ", 1, "EMPLOYEE"],                         // 15
  ["Pooja", "Deshmukh", "Engineering", "Senior Software Engineer", "Bengaluru Hub", 2, "EMPLOYEE"],             // 16
  ["Vignesh", "Murugan", "Engineering", "Software Engineer", "Chennai HQ", 1, "EMPLOYEE"],                      // 17
  ["Isha", "Bhatt", "Engineering", "Associate Engineer", "Hyderabad Centre", 2, "EMPLOYEE"],                    // 18
  ["Naveen", "Chandran", "Engineering", "Software Engineer", "Bengaluru Hub", 2, "EMPLOYEE"],                   // 19
  ["Shruti", "Hegde", "Product", "Product Manager", "Bengaluru Hub", -1, "MANAGER"],                            // 20
  ["Manoj", "Prabhu", "Product", "Product Manager", "Chennai HQ", 20, "EMPLOYEE"],                              // 21
  ["Tanvi", "Joshi", "Product", "Associate Product Manager", "Hyderabad Centre", 20, "EMPLOYEE"],               // 22
  ["Gautham", "Sundar", "Product", "Associate Product Manager", "Chennai HQ", 20, "EMPLOYEE"],                  // 23
  ["Aishwarya", "Ramesh", "Design", "Senior Designer", "Chennai HQ", -1, "MANAGER"],                            // 24
  ["Farhan", "Sheikh", "Design", "Product Designer", "Bengaluru Hub", 24, "EMPLOYEE"],                          // 25
  ["Deepika", "Shankar", "Design", "Product Designer", "Chennai HQ", 24, "EMPLOYEE"],                           // 26
  ["Yusuf", "Ali", "Design", "Product Designer", "Hyderabad Centre", 24, "EMPLOYEE"],                           // 27
  ["Revathi", "Kannan", "Human Resources", "HR Executive", "Chennai HQ", 3, "EMPLOYEE"],                        // 28
  ["Sanjay", "Mehta", "Human Resources", "Talent Acquisition Lead", "Bengaluru Hub", 3, "EMPLOYEE"],            // 29
  ["Bhavana", "Rao", "Human Resources", "HR Executive", "Hyderabad Centre", 3, "EMPLOYEE"],                     // 30
  ["Suresh", "Babu", "Finance", "Finance Manager", "Chennai HQ", -1, "MANAGER"],                                // 31
  ["Nisha", "Thomas", "Finance", "Senior Accountant", "Chennai HQ", 31, "EMPLOYEE"],                            // 32
  ["Akash", "Verma", "Finance", "Finance Analyst", "Bengaluru Hub", 31, "EMPLOYEE"],                            // 33
  ["Padma", "Lakshmi", "Finance", "Finance Analyst", "Chennai HQ", 31, "EMPLOYEE"],                             // 34
  ["Imran", "Khan", "Sales", "Sales Manager", "Hyderabad Centre", -1, "MANAGER"],                               // 35
  ["Swati", "Agarwal", "Sales", "Account Executive", "Bengaluru Hub", 35, "EMPLOYEE"],                          // 36
  ["Dinesh", "Kumar", "Sales", "Business Development Lead", "Chennai HQ", 35, "EMPLOYEE"],                      // 37
  ["Rekha", "Sundaram", "Sales", "Account Executive", "Chennai HQ", 35, "EMPLOYEE"],                            // 38
  ["Varun", "Malhotra", "Sales", "Account Executive", "Hyderabad Centre", 35, "EMPLOYEE"],                      // 39
  ["Jayanthi", "Arumugam", "Operations", "Operations Manager", "Chennai HQ", -1, "MANAGER"],                    // 40
  ["Prakash", "Raj", "Operations", "Operations Executive", "Chennai HQ", 40, "EMPLOYEE"],                       // 41
  ["Anjali", "Das", "Operations", "Operations Executive", "Bengaluru Hub", 40, "EMPLOYEE"],                     // 42
  ["Mohan", "Das", "Operations", "Operations Executive", "Hyderabad Centre", 40, "EMPLOYEE"],                   // 43
  ["Sowmya", "Narayan", "IT", "Systems Administrator", "Bengaluru Hub", 5, "EMPLOYEE"],                         // 44
  ["Kiran", "Patil", "IT", "IT Support Engineer", "Bengaluru Hub", 5, "EMPLOYEE"],                              // 45
  ["Ramya", "Sekar", "IT", "IT Support Engineer", "Chennai HQ", 5, "EMPLOYEE"],                                 // 46
  ["Tarun", "Bose", "IT", "IT Support Engineer", "Hyderabad Centre", 5, "EMPLOYEE"],                            // 47
  ["Charan", "Teja", "Engineering", "Software Engineer", "Hyderabad Centre", 2, "EMPLOYEE"],                    // 48
  ["Madhumita", "Seshadri", "Engineering", "Associate Engineer", "Chennai HQ", 1, "EMPLOYEE"],                  // 49
  ["Abhishek", "Dubey", "Engineering", "Software Engineer", "Bengaluru Hub", 2, "EMPLOYEE"],                    // 50
];
PEOPLE[3]![5] = 4; // HR Business Partner reports to the CPO

async function main() {
  console.log("Clearing old demo data…");
  for (const t of ["punch", "attendanceDevice", "auditLog", "notification", "learningProgress", "eventRegistration", "documentAcknowledgement", "documentVersion", "ticketComment", "assetAssignment", "leaveApproval", "regularizationRequest", "attendance", "payslip", "reimbursement", "userSkill", "leaveBalance", "leaveRequest", "hRRequest", "iTTicket", "announcement", "event", "document", "documentCategory", "asset", "knowledgeArticle", "faq", "jobOpening", "learningResource", "benefit", "holiday", "leaveType", "employeeProfile", "userRole", "rolePermission", "user", "role", "permission", "department", "designation", "location", "systemSetting"] as const) {
    await (db as unknown as Record<string, { deleteMany: () => Promise<unknown> }>)[t]!.deleteMany();
  }
  const hash = await bcrypt.hash(PASSWORD, 10);

  // roles & permissions
  const perms = await Promise.all(Object.entries(PERMISSIONS).map(([key, label]) => db.permission.create({ data: { key, label } })));
  const roles: Record<string, string> = {};
  for (const key of Object.keys(ROLE_PERMISSIONS) as RoleKey[]) {
    const r = await db.role.create({ data: { key, name: ROLE_LABEL[key], description: `${ROLE_LABEL[key]} access` } });
    roles[key] = r.id;
    await db.rolePermission.createMany({ data: perms.filter((p) => ROLE_PERMISSIONS[key].includes(p.key as never)).map((p) => ({ roleId: r.id, permissionId: p.id })) });
  }

  // org
  const dept = Object.fromEntries(await Promise.all(DEPTS.map(async ([name, code]) => [name, (await db.department.create({ data: { name, code } })).id] as const)));
  const desig = Object.fromEntries(await Promise.all(DESIGNATIONS.map(async ([title, level]) => [title, (await db.designation.create({ data: { title, level } })).id] as const)));
  const loc = Object.fromEntries(await Promise.all(LOCATIONS.map(async ([name, city, address]) => [name, (await db.location.create({ data: { name, city, address } })).id] as const)));

  // people (first pass: users and profiles; second pass: managers)
  const users: { id: string; profileId: string; name: string; role: RoleKey; deptName: string; idx: number }[] = [];
  const all: P[] = [...PEOPLE, ["Nexora", "Admin", "IT", "Systems Administrator", "Chennai HQ", -1, "SUPER_ADMIN"]];
  for (let i = 0; i < all.length; i++) {
    const [first, last, d, ds, l, , role] = all[i]!;
    const email = role === "SUPER_ADMIN" ? "admin@nexora.example" : `${first}.${last}`.toLowerCase() + "@nexora.example";
    const u = await db.user.create({
      data: {
        email, name: `${first} ${last}`, passwordHash: hash, onboarded: i !== 14,   // one new joiner still has to do the first-time setup
        roles: { create: [{ roleId: roles[role]! }, ...(role !== "EMPLOYEE" && role !== "MANAGER" ? [{ roleId: roles["EMPLOYEE"]! }] : [])] },
        profile: { create: { employeeCode: `NX${String(1000 + i)}`, phone: `+91 9${int(100000000, 999999999)}`, joinedOn: day(-int(60, 2200)), departmentId: dept[d]!, designationId: desig[ds]!, locationId: loc[l]!, bio: i % 3 === 0 ? "Building things people love at Nexora." : "", showPhone: i % 2 === 0, emergencyContact: `${pick(["Anand", "Latha", "Ravi", "Sudha"])} ${last}, +91 9${int(100000000, 999999999)}`, isRemote: i % 9 === 0 } },
      },
      include: { profile: true },
    });
    users.push({ id: u.id, profileId: u.profile!.id, name: u.name, role, deptName: d, idx: i });
  }
  for (let i = 0; i < PEOPLE.length; i++) {
    const m = PEOPLE[i]![5];
    if (m >= 0) await db.employeeProfile.update({ where: { id: users[i]!.profileId }, data: { managerId: users[m]!.profileId } });
  }
  const admin = users[users.length - 1]!;
  await db.employeeProfile.update({ where: { id: admin.profileId }, data: { managerId: users[4]!.profileId } });
  for (const [name, head] of [["Engineering", 0], ["Human Resources", 4], ["IT", 5], ["Product", 20], ["Design", 24], ["Finance", 31], ["Sales", 35], ["Operations", 40]] as const) await db.department.update({ where: { name }, data: { headId: users[head]!.id } });

  const skillPool = ["TypeScript", "React", "Python", "SQL", "Figma", "Project management", "Cloud (AWS)", "Data analysis", "Public speaking", "Recruiting", "Negotiation", "Kubernetes", "Security basics", "Excel modelling"];
  for (const u of users) for (const s of [pick(skillPool), pick(skillPool), pick(skillPool)].filter((x, i, a) => a.indexOf(x) === i)) await db.userSkill.create({ data: { userId: u.id, skill: s, level: int(2, 5) } });

  // leave
  const lt = await Promise.all([
    ["Casual Leave", "CL", 12, false, false, "#6366f1"], ["Sick Leave", "SL", 10, false, true, "#ef4444"], ["Earned Leave", "EL", 15, true, false, "#10b981"],
    ["Comp-off", "CO", 4, false, false, "#f59e0b"], ["Maternity / Paternity", "MP", 90, false, true, "#ec4899"], ["Work From Home", "WFH", 0, false, false, "#0ea5e9"],
  ].map(([name, code, annualQuota, carryForward, requiresAttachment, color]) => db.leaveType.create({ data: { name: name as string, code: code as string, annualQuota: annualQuota as number, carryForward: carryForward as boolean, requiresAttachment: requiresAttachment as boolean, color: color as string } })));
  const year = new Date().getFullYear();
  for (const u of users) for (const t of lt) { if (t.code === "MP" || t.code === "WFH") continue; await db.leaveBalance.create({ data: { userId: u.id, leaveTypeId: t.id, year, total: t.annualQuota, used: Math.min(t.annualQuota, int(0, Math.ceil(t.annualQuota / 2))) } }); }

  const holidays2026: [string, string, boolean][] = [["New Year's Day", "2026-01-01", false], ["Pongal", "2026-01-14", false], ["Republic Day", "2026-01-26", false], ["Holi", "2026-03-04", true], ["Ugadi", "2026-03-19", false], ["Good Friday", "2026-04-03", true], ["Tamil New Year", "2026-04-14", false], ["May Day", "2026-05-01", false], ["Bakrid", "2026-05-27", true], ["Independence Day", "2026-08-15", false], ["Vinayaka Chaturthi", "2026-09-14", false], ["Gandhi Jayanti", "2026-10-02", false], ["Ayudha Pooja", "2026-10-19", false], ["Deepavali", "2026-11-08", false], ["Christmas", "2026-12-25", false]];
  for (const [name, date, optional] of holidays2026) await db.holiday.create({ data: { name, date: new Date(date + "T00:00:00"), optional } });

  const statuses: RequestStatus[] = ["PENDING", "PENDING", "APPROVED", "APPROVED", "APPROVED", "REJECTED"];
  const employees = users.filter((u) => u.role === "EMPLOYEE" || u.role === "MANAGER");
  let leaveCount = 0;
  for (const u of employees) {
    for (let k = 0; k < (u.idx < 14 ? 3 : int(0, 2)); k++) {
      const status0 = pick(statuses); const start = status0 === "PENDING" ? day(int(2, 40)) : day(int(-70, 20)); const days = int(1, 4); const end = new Date(start); end.setDate(end.getDate() + days - 1);
      const status = status0; const type = pick(lt.filter((t) => t.code !== "MP" && t.code !== "WFH"));
      const lr = await db.leaveRequest.create({ data: { userId: u.id, leaveTypeId: type.id, startDate: start, endDate: end, days, reason: pick(["Family function", "Medical appointment", "Short trip", "Personal work", "Festival travel", "Rest and recharge"]), status } });
      const mgr = PEOPLE[u.idx]?.[5] ?? -1;
      if (status !== "PENDING" && mgr >= 0) await db.leaveApproval.create({ data: { leaveRequestId: lr.id, approverId: users[mgr]!.id, decision: status, comment: status === "APPROVED" ? "Approved. Enjoy!" : "Team is short staffed that week, please pick another date." } });
      leaveCount++;
    }
  }
  console.log(`  ${leaveCount} leave requests`);

  // attendance: last 45 working days
  for (const u of users) {
    const rows = [];
    for (let o = -45; o <= 0; o++) {
      const d = day(o); if (isWeekend(d)) continue;
      if (holidays2026.some(([, h]) => new Date(h + "T00:00:00").getTime() === d.getTime())) { rows.push({ userId: u.id, date: d, kind: "HOLIDAY" as const }); continue; }
      const r = rnd();
      if (r < 0.05) rows.push({ userId: u.id, date: d, kind: "LEAVE" as const });
      else if (r < 0.22) rows.push({ userId: u.id, date: d, kind: "WFH" as const, checkIn: at(d, int(9, 10), int(0, 59)), checkOut: at(d, int(18, 19), int(0, 59)) });
      else rows.push({ userId: u.id, date: d, kind: "PRESENT" as const, checkIn: at(d, int(8, 10), int(0, 59)), checkOut: o === 0 ? null : at(d, int(17, 20), int(0, 59)) });
    }
    await db.attendance.createMany({ data: rows });
  }
  for (const u of employees.slice(0, 6)) await db.regularizationRequest.create({ data: { userId: u.id, date: day(-int(2, 12)), checkIn: "09:30", checkOut: "18:30", reason: "Forgot to check in; was in a client call.", status: pick(["PENDING", "PENDING", "APPROVED"] as RequestStatus[]) } });

  // HR requests & IT tickets
  const hrSubjects: [string, string][] = [["PAYROLL", "Salary slip shows wrong HRA"], ["BENEFITS", "Add my spouse to the health insurance"], ["REIMBURSEMENT", "Client visit travel claim pending"], ["TRAVEL", "Travel approval for Bengaluru offsite"], ["HR", "Employment verification letter"], ["GENERAL", "Update my bank account details"], ["PAYROLL", "Tax declaration deadline question"], ["BENEFITS", "Gym membership reimbursement"], ["HR", "Request to change reporting manager"], ["GENERAL", "ID card replacement"]];
  const hrUsers = users.filter((u) => u.deptName === "Human Resources");
  for (let i = 0; i < 12; i++) {
    const [category, subject] = hrSubjects[i % hrSubjects.length]!; const who = pick(employees); const created = day(-int(0, 25));
    const status = pick(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED", "OPEN"] as WorkStatus[]);
    const r = await db.hRRequest.create({ data: { code: `HR-${1000 + i}`, requesterId: who.id, assigneeId: status === "OPEN" ? null : pick(hrUsers).id, category: category as never, subject, description: `${subject}. Please let me know what else is needed.`, priority: pick(["LOW", "MEDIUM", "MEDIUM", "HIGH"] as Priority[]), status, dueAt: new Date(created.getTime() + 3 * 86400000), createdAt: created } });
    if (status !== "OPEN") await db.ticketComment.create({ data: { authorId: pick(hrUsers).id, hrRequestId: r.id, body: "Thanks, we are looking into this and will update you shortly." } });
  }
  const itSubjects: [string, string][] = [["LAPTOP", "Laptop battery drains in two hours"], ["SOFTWARE", "Need JetBrains IDE licence"], ["NETWORK", "VPN keeps disconnecting"], ["ACCESS", "Access to the staging database"], ["HARDWARE", "External monitor not detected"], ["SOFTWARE", "Install Figma on my laptop"], ["NETWORK", "Wi-Fi slow on 3rd floor Chennai"], ["ACCESS", "Reset my GitHub SSO"], ["LAPTOP", "Laptop fan very loud"], ["OTHER", "Request for a standing desk"], ["SOFTWARE", "Zoom licence expired"], ["HARDWARE", "Keyboard keys stuck"], ["ACCESS", "Add me to the finance shared drive"], ["NETWORK", "Cannot reach the internal wiki"], ["LAPTOP", "Blue screen after update"], ["SOFTWARE", "Slack notifications not working"], ["OTHER", "Printer on 2nd floor out of toner"], ["ACCESS", "Offboarding: remove contractor access"], ["HARDWARE", "Request a second monitor"], ["SOFTWARE", "Install Docker Desktop"]];
  const itUsers = users.filter((u) => u.deptName === "IT");
  for (let i = 0; i < itSubjects.length; i++) {
    const [category, subject] = itSubjects[i]!; const who = pick(employees); const created = day(-int(0, 30));
    const status = pick(["OPEN", "IN_PROGRESS", "ON_HOLD", "RESOLVED", "CLOSED", "OPEN", "IN_PROGRESS"] as WorkStatus[]);
    const t = await db.iTTicket.create({ data: { code: `IT-${2000 + i}`, requesterId: who.id, assigneeId: status === "OPEN" ? null : pick(itUsers).id, category: category as never, subject, description: `${subject}. This is affecting my work, please help.`, priority: pick(["LOW", "MEDIUM", "MEDIUM", "HIGH", "URGENT"] as Priority[]), status, dueAt: new Date(created.getTime() + 2 * 86400000), createdAt: created } });
    if (status !== "OPEN") { await db.ticketComment.create({ data: { authorId: pick(itUsers).id, itTicketId: t.id, body: "Picked this up. Checking with the vendor." } }); await db.ticketComment.create({ data: { authorId: pick(itUsers).id, itTicketId: t.id, body: "Internal: same issue seen on two other laptops from this batch.", internal: true } }); }
  }
  for (const [title, category, body] of [["Fix VPN disconnects", "NETWORK", "1. Open the VPN client and choose Settings.\n2. Switch the protocol to IKEv2.\n3. Restart the client. If it still drops, raise a ticket with your location."], ["Request a software licence", "SOFTWARE", "Raise a Software ticket with the product name and your manager's approval. Standard tools are installed within one working day."], ["Set up multi-factor authentication", "ACCESS", "Install the authenticator app, scan the QR code on the security page, and save your backup codes in the company password manager."], ["Laptop running slowly", "LAPTOP", "Restart weekly, keep 20% disk free, and close unused browser tabs. If it persists, raise a Laptop ticket."], ["Connect to office Wi-Fi", "NETWORK", "Choose Nexora-Secure and sign in with your work email. Guests should use Nexora-Guest."], ["Returning a laptop or monitor", "HARDWARE", "Raise an asset return request. IT will arrange pickup or you can hand it over at the IT desk."]] as const) await db.knowledgeArticle.create({ data: { title, category, body, views: int(20, 400), helpful: int(5, 80) } });

  // assets
  const assetKinds: [string, string][] = [["MacBook Pro 14", "Laptop"], ["Dell XPS 15", "Laptop"], ["ThinkPad T14", "Laptop"], ["Dell UltraSharp 27", "Monitor"], ["iPhone 14", "Mobile"], ["Logitech MX Keys", "Keyboard"]];
  for (let i = 0; i < 40; i++) {
    const [name, type] = assetKinds[i % assetKinds.length]!; const holder = i < 34 ? users[i % users.length]! : null;
    const a = await db.asset.create({ data: { tag: `NX-AST-${String(100 + i)}`, name, type, serial: `SN${int(10000000, 99999999)}`, status: holder ? "ASSIGNED" : i % 2 ? "IN_STOCK" : "REPAIR", purchasedOn: day(-int(100, 1000)), warrantyEnds: day(int(-60, 700)) } });
    if (holder) await db.assetAssignment.create({ data: { assetId: a.id, userId: holder.id, assignedOn: day(-int(30, 600)) } });
  }

  // documents & policies
  const cats = Object.fromEntries(await Promise.all(["HR", "Finance", "Security", "Engineering", "Onboarding", "Benefits"].map(async (name) => [name, (await db.documentCategory.create({ data: { name, slug: name.toLowerCase() } })).id] as const)));
  const docs: [string, string, string[], boolean, RoleKey[]][] = [
    ["Code of Conduct", "HR", ["policy", "ethics"], true, []], ["Leave Policy 2026", "HR", ["leave", "policy"], true, []], ["Work From Home Policy", "HR", ["wfh", "policy"], true, []], ["Anti-Harassment (POSH) Policy", "HR", ["posh", "policy"], true, []],
    ["Performance Review Guide", "HR", ["performance"], false, []], ["Expense Reimbursement Policy", "Finance", ["expenses", "policy"], true, []], ["Travel Policy", "Finance", ["travel"], false, []], ["Procurement Guidelines", "Finance", ["procurement"], false, ["MANAGER", "HR_ADMIN", "SUPER_ADMIN"]],
    ["Information Security Policy", "Security", ["security", "policy"], true, []], ["Acceptable Use Policy", "Security", ["security"], true, []], ["Incident Response Playbook", "Security", ["security", "runbook"], false, ["IT_ADMIN", "SUPER_ADMIN"]], ["Data Classification Standard", "Security", ["data"], false, []],
    ["Engineering Handbook", "Engineering", ["handbook"], false, []], ["Code Review Guidelines", "Engineering", ["code", "review"], false, []], ["On-call Runbook", "Engineering", ["oncall"], false, ["MANAGER", "IT_ADMIN", "SUPER_ADMIN"]], ["Release Management Process", "Engineering", ["release"], false, []],
    ["New Joiner Checklist", "Onboarding", ["onboarding"], false, []], ["First 30 Days Guide", "Onboarding", ["onboarding"], false, []], ["Office Map: Chennai HQ", "Onboarding", ["office"], false, []],
    ["Health Insurance Summary", "Benefits", ["insurance"], false, []], ["Provident Fund FAQ", "Benefits", ["pf"], false, []], ["Learning & Development Budget", "Benefits", ["learning"], false, []], ["Salary Revision Policy", "HR", ["salary"], false, ["HR_ADMIN", "SUPER_ADMIN"]],
  ];
  const hrSuper = users[3]!;
  for (const [title, cat, tags, mandatory, audience] of docs) {
    const d = await db.document.create({ data: { title, categoryId: cats[cat]!, tags, mandatory, audience, version: int(1, 3), uploadedById: hrSuper.id, description: `Official ${title.toLowerCase()} for all Nexora employees. Please read it carefully.`,
      content: `# ${title}\n\nThis document describes how Nexora Technologies handles ${title.toLowerCase()}.\n\n## Purpose\nTo keep every employee informed, safe and treated fairly.\n\n## Scope\nApplies to all employees, contractors and interns across Chennai, Bengaluru and Hyderabad.\n\n## Key points\n- Follow the process described here and ask your manager or HR if anything is unclear.\n- Exceptions need written approval from the relevant department head.\n- This policy is reviewed every year.\n\n## Contact\nWrite to hr@nexora.example or raise an HR request in the portal.`, createdAt: day(-int(10, 400)) } });
    for (let v = 1; v <= d.version; v++) await db.documentVersion.create({ data: { documentId: d.id, version: v, note: v === 1 ? "Initial release" : "Updated wording and examples" } });
    if (mandatory) for (const u of users.slice(0, int(18, 40))) await db.documentAcknowledgement.create({ data: { documentId: d.id, userId: u.id, version: d.version } }).catch(() => undefined);
  }

  // announcements & events
  const ann: [string, string, boolean, boolean][] = [
    ["Welcome to the new Nexora Employee Portal", "Everything you need for work now lives in one place: leave, payslips, IT help, policies and your colleagues. Press Ctrl K anywhere to search.", true, true],
    ["Q2 town hall: Thursday 4 PM", "Join the leadership team for the quarterly town hall. Dial-in details are in your calendar. Questions can be submitted in advance on the events page.", true, false],
    ["Health insurance renewal: action needed", "Our group health policy renews next month. Review your dependants and submit changes to HR before the 20th.", false, true],
    ["New joiners this month", "Please welcome six new colleagues across Engineering, Sales and Design. Say hello in the directory and help them settle in.", false, false],
    ["Information security awareness month", "All employees must complete the security awareness course and acknowledge the updated Information Security Policy this month.", true, false],
    ["Office closed for Deepavali", "All offices are closed on 8 November. Support teams will run an on-call rota. Happy Deepavali to you and your family.", false, false],
    ["Hyderabad centre moves to the 5th floor", "From Monday the Hyderabad team sits on the 5th floor of Raheja Mindspace. Badges have been updated; contact Operations for help.", false, false],
    ["Introducing the learning budget", "Every employee now has a yearly learning budget. Browse courses in Learning & career and request reimbursement under Payroll.", false, true],
    ["Engineering hack week", "Hack week starts on the 12th. Form a team, pick a problem, and demo on Friday. Prizes for the three best ideas.", false, false],
    ["Payroll cut-off reminder", "Submit reimbursement claims and tax declarations by the 22nd to be included in this month's payroll.", false, false],
    ["Wellness webinar: sleep and focus", "A free session by our wellness partner on healthy routines. Optional, open to everyone, recording shared afterwards.", false, false],
    ["Referral bonus doubled", "Refer a friend for an open role and earn double the usual bonus this quarter. See Careers for the list of openings.", false, false],
  ];
  for (const [i, [title, body, pinned, featured]] of ann.entries()) await db.announcement.create({ data: { title, body, pinned, featured, authorId: hrSuper.id, publishAt: day(-i * 2), expiresAt: i === 5 ? day(30) : null } });
  const evts: [string, string, number, number, boolean][] = [["Quarterly town hall", "Chennai HQ, Auditorium + online", 3, 1, false], ["Engineering hack week demo day", "All offices", 12, 3, true], ["Wellness webinar: sleep and focus", "Online", 5, 1, true], ["Women in Tech meetup", "Bengaluru Hub", 18, 2, true], ["Annual day celebration", "Hyderabad Centre", 40, 4, true], ["Security awareness workshop", "Online", 8, 1, false], ["Open house with the CEO", "Chennai HQ", 24, 1, true], ["Weekend cricket tournament", "Chennai ground", 30, 8, true]];
  for (const [title, location, off, hours, optional] of evts) {
    const e = await db.event.create({ data: { title, description: `${title}. All are welcome; lunch and refreshments provided at on-site events.`, location, startsAt: at(day(off), 16), endsAt: at(day(off), 16 + hours), optional, capacity: optional ? 60 : 0 } });
    if (optional) for (const u of users.slice(0, int(5, 20))) await db.eventRegistration.create({ data: { eventId: e.id, userId: u.id } });
  }

  // payroll
  for (const u of users) {
    const lvl = DESIGNATIONS.find((d) => d[0] === PEOPLE[u.idx]?.[3])?.[1] ?? 2; const basic = Math.round((30000 + lvl * 14000 + int(0, 8000)) / 100) * 100;
    for (let m = 0; m < 6; m++) {
      const d = new Date(); d.setMonth(d.getMonth() - m - 1); const hra = Math.round(basic * 0.4), allowances = Math.round(basic * 0.25), bonus = m === 3 ? Math.round(basic * 0.5) : 0, pf = Math.round(basic * 0.12), tax = Math.round((basic + hra + allowances + bonus) * 0.08);
      await db.payslip.create({ data: { userId: u.id, month: d.getMonth() + 1, year: d.getFullYear(), basic, hra, allowances, bonus, pf, tax, otherDeductions: 200, netPay: basic + hra + allowances + bonus - pf - tax - 200, paidOn: new Date(d.getFullYear(), d.getMonth() + 1, 0) } });
    }
    if (u.idx % 3 === 0) await db.reimbursement.create({ data: { userId: u.id, title: pick(["Client visit cab fare", "Team lunch", "Internet bill", "Conference ticket", "Gym membership"]), category: pick(["Travel", "Meals", "Utilities", "Learning", "Wellness"]), amount: int(5, 80) * 100, status: pick(["PENDING", "APPROVED", "APPROVED", "REJECTED"] as RequestStatus[]), submittedOn: day(-int(1, 40)) } });
  }
  for (const [name, kind, description, coverage, provider] of [["Group Health Insurance", "Insurance", "Covers you, your spouse, two children and parents up to the sum insured.", "₹5,00,000 family floater", "Star Health"], ["Term Life Cover", "Insurance", "Company-paid term cover for every full-time employee.", "₹50,00,000", "HDFC Life"], ["Provident Fund", "Retirement", "12% of basic, matched by Nexora.", "EPF", "EPFO"], ["Wellness Allowance", "Allowance", "Gym, yoga or mental-health apps, reimbursed yearly.", "₹12,000 per year", "Nexora"], ["Learning Budget", "Learning", "Courses, certifications and books.", "₹30,000 per year", "Nexora"], ["Meal Card", "Allowance", "Tax-free meal vouchers loaded monthly.", "₹2,200 per month", "Sodexo"]] as const) await db.benefit.create({ data: { name, kind, description, coverage, provider } });

  // learning, careers, faq
  const learning: [string, string, string, number, string][] = [["TypeScript Deep Dive", "Internal Academy", "Course", 6, "Intermediate"], ["Cloud Foundations (AWS)", "AWS Training", "Certification", 20, "Beginner"], ["Effective Code Reviews", "Internal Academy", "Course", 2, "Beginner"], ["Leading Without Authority", "LinkedIn Learning", "Course", 4, "Intermediate"], ["Information Security Awareness", "Internal Academy", "Mandatory", 1, "Beginner"], ["Data Analysis with SQL", "Coursera", "Course", 15, "Beginner"], ["Product Discovery Workshop", "Internal Academy", "Workshop", 8, "Intermediate"], ["Design Systems at Scale", "Frontend Masters", "Course", 7, "Advanced"], ["Negotiation Skills", "LinkedIn Learning", "Course", 3, "Intermediate"], ["Kubernetes for Developers", "CNCF", "Certification", 25, "Intermediate"]];
  const lr = await Promise.all(learning.map(([title, provider, kind, durationHrs, level]) => db.learningResource.create({ data: { title, provider, kind, durationHrs, level, description: `${title} by ${provider}.` } })));
  for (const u of users.slice(0, 30)) for (const r of [pick(lr), pick(lr)].filter((x, i, a) => a.indexOf(x) === i)) await db.learningProgress.create({ data: { userId: u.id, resourceId: r.id, percent: pick([0, 20, 45, 70, 100]) } });
  for (const [title, department, location, level] of [["Senior Backend Engineer", "Engineering", "Chennai HQ", "Senior"], ["Product Designer", "Design", "Bengaluru Hub", "Mid"], ["Engineering Manager, Platform", "Engineering", "Hyderabad Centre", "Lead"], ["Talent Acquisition Partner", "Human Resources", "Chennai HQ", "Mid"], ["Financial Controller", "Finance", "Chennai HQ", "Lead"], ["Account Executive, Enterprise", "Sales", "Hyderabad Centre", "Mid"]] as const) await db.jobOpening.create({ data: { title, department, location, level, description: `We are hiring a ${title}. Internal candidates get first look and a guaranteed conversation with the hiring manager.` } });
  for (const [category, question, answer] of [["Leave", "How many casual leaves do I get?", "12 per calendar year. They do not carry forward."], ["Leave", "How do I cancel an approved leave?", "Open Leave, find the request and choose Cancel. Your manager is notified."], ["Payroll", "When is salary credited?", "On the last working day of every month."], ["Payroll", "Where do I find my Form 16?", "Payroll & benefits, then Tax documents."], ["IT", "I forgot my password", "Use Forgot password on the sign-in page, or raise an Access ticket."], ["IT", "How do I request a new laptop?", "Raise an Asset request in the IT helpdesk with your manager's approval."], ["HR", "How do I update my bank details?", "Raise an HR request under Payroll with a cancelled cheque attached."], ["Attendance", "I forgot to check in. What now?", "Raise a regularisation request in Attendance within 3 days."]] as const) await db.faq.create({ data: { category, question, answer } });

  // notifications, settings, audit
  for (const u of users.slice(0, 20)) for (const [title, body, href] of [["Welcome to the new portal", "Take a quick tour of your dashboard.", "/dashboard"], ["Policy acknowledgement due", "Please acknowledge the updated Information Security Policy.", "/documents"]] as const) await db.notification.create({ data: { userId: u.id, title, body, href, read: rnd() > 0.5 } });
  for (const [key, value] of [["brand.name", "Nexora Technologies"], ["brand.accent", "#4f46e5"], ["feature.learning", "on"], ["feature.careers", "on"], ["feature.events", "on"], ["feature.attendance", "on"], ["session.idle_minutes", "30"], ["integration.sso", "not configured"], ["integration.hrms", "not configured"], ["integration.payroll", "not configured"], ["integration.itsm", "not configured"]]) await db.systemSetting.create({ data: { key, value } });
  for (const [action, entity, detail] of [["employee.create", "User", "Created Charan Teja"], ["policy.publish", "Document", "Published Leave Policy 2026"], ["leave.config", "LeaveType", "Changed Casual Leave quota to 12"], ["role.assign", "User", "Made Kavya Menon an HR Admin"], ["announcement.publish", "Announcement", "Published Welcome to the new portal"]]) await db.auditLog.create({ data: { actorId: pick([admin, users[3]!]).id, action, entity, detail, createdAt: day(-int(0, 20)) } });

  console.log(`Done. ${users.length} employees. Demo password for everyone: ${PASSWORD}`);
}
main().then(() => db.$disconnect()).catch(async (e) => { console.error(e); await db.$disconnect(); process.exit(1); });

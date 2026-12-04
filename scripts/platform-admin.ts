// Grants or revokes platform-admin status. Deliberately a command-line tool, not an API:
// nobody can make themselves (or anyone else) a platform admin through the app.
//
//   npm run platform-admin -- list
//   npm run platform-admin -- grant someone@example.com
//   npm run platform-admin -- revoke someone@example.com
import "dotenv/config";
import prisma from "../src/lib/prisma.js";

const [command, rawEmail] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();

const usage = () => {
  console.error("Usage: npm run platform-admin -- <list | grant <email> | revoke <email>>");
  process.exitCode = 1;
};

const record = async (organizationId: number | undefined, action: string, userId: number, who: string) => {
  // Audit entries belong to a workspace, so use the person's own.
  if (organizationId === undefined) return;
  await prisma.auditLog.create({
    data: { organizationId, action, entityType: "User", entityId: String(userId), metadata: { via: "cli", email: who } },
  });
};

try {
  if (command === "list") {
    const admins = await prisma.user.findMany({
      where: { platformRole: "SUPPORT_ADMIN" },
      select: { id: true, name: true, email: true, status: true },
      orderBy: { id: "asc" },
    });
    if (admins.length === 0) console.log("No platform admins.");
    for (const admin of admins) console.log(`${admin.id}\t${admin.email}\t${admin.name}\t${admin.status}`);
  } else if ((command === "grant" || command === "revoke") && email) {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, status: true, platformRole: true, memberships: { take: 1, select: { organizationId: true } } },
    });
    if (!user) {
      console.error(`No account with the email ${email}.`);
      process.exitCode = 1;
    } else if (command === "grant") {
      if (user.status !== "ACTIVE") {
        console.error("That account is disabled; enable it first.");
        process.exitCode = 1;
      } else if (user.platformRole === "SUPPORT_ADMIN") {
        console.log(`${email} is already a platform admin.`);
      } else {
        await prisma.user.update({ where: { id: user.id }, data: { platformRole: "SUPPORT_ADMIN" } });
        await record(user.memberships[0]?.organizationId, "platform.admin_granted", user.id, email);
        console.log(`${email} is now a platform admin.`);
      }
    } else if (user.platformRole !== "SUPPORT_ADMIN") {
      console.log(`${email} is not a platform admin.`);
    } else {
      await prisma.user.update({ where: { id: user.id }, data: { platformRole: "NONE" } });
      await record(user.memberships[0]?.organizationId, "platform.admin_revoked", user.id, email);
      console.log(`${email} is no longer a platform admin.`);
    }
  } else {
    usage();
  }
} finally {
  await prisma.$disconnect();
}

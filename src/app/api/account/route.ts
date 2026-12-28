import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { clearSessionCookie, cleanName, passwordIssues, sessionPayload, sha256, validDob } from "@/lib/auth";
import { deleteUser, getUserData, updateUser } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
export const dynamic = "force-dynamic";

// Account actions. Sensitive changes (age/DOB, password, deletion) always
// require the current password — age is self-declared and age-gated, and
// this stops a borrowed session from silently unlocking the adult catalog.
export async function POST(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const action = body.action;

  const checkPassword = async () =>
    typeof body.password === "string" && (await bcrypt.compare(body.password, user.passwordHash));

  switch (action) {
    case "changeName": {
      const name = cleanName(body.name);
      if (name.length < 2) return err("Please enter a valid name.");
      await updateUser(user.id, { name });
      return NextResponse.json(await sessionPayload({ ...user, name }));
    }
    case "changeAge": {
      if (!(await checkPassword())) return err("Current password is incorrect.", 403);
      if (!validDob(body.dob)) return err("Please enter a valid date of birth.");
      await updateUser(user.id, { dob: body.dob as string });
      return NextResponse.json(await sessionPayload({ ...user, dob: body.dob as string }));
    }
    case "changePassword": {
      if (!(await checkPassword())) return err("Current password is incorrect.", 403);
      const issues = passwordIssues(body.newPassword);
      if (issues.length) return err(`New password needs ${issues.join(", ")}.`);
      await updateUser(user.id, { passwordHash: await bcrypt.hash(body.newPassword as string, 12) });
      return NextResponse.json({ ok: true, message: "Password updated." });
    }
    case "verifyPin": {
      const data = await getUserData(user.id);
      if (!data.preferences.kidsPinHash) return NextResponse.json({ ok: true });
      const ok = typeof body.pin === "string" && sha256(body.pin) === data.preferences.kidsPinHash;
      return ok ? NextResponse.json({ ok: true }) : err("Incorrect PIN.", 403);
    }
    case "export": {
      const data = await getUserData(user.id);
      return NextResponse.json({
        exportedAt: new Date().toISOString(),
        account: { name: user.name, email: user.email, dob: user.dob, createdAt: user.createdAt },
        preferences: { ...data.preferences, kidsPinHash: undefined },
        history: data.history,
        watchlist: data.watchlist,
        ratings: data.ratings,
        lists: data.lists,
      });
    }
    case "deleteAccount": {
      if (user.id === "demo-user") return err("The shared demo account cannot be deleted.", 403);
      if (!(await checkPassword())) return err("Current password is incorrect.", 403);
      if (body.confirm !== "DELETE") return err('Type DELETE to confirm account deletion.');
      await deleteUser(user.id);
      await clearSessionCookie();
      return NextResponse.json({ ok: true, message: "Account deleted." });
    }
    default:
      return err("Unknown action.");
  }
}

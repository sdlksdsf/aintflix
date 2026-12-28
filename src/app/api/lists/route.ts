import { NextResponse } from "next/server";
import { newId } from "@/lib/auth";
import { getUserData, saveUserData } from "@/lib/store";
import { err, isResponse, readJson, requireUser } from "@/lib/api";
import { mergeTitleSnapshots, sanitizeTitleSnapshot, type CustomList } from "@/lib/types";
export const dynamic = "force-dynamic";

const cleanListName = (s: unknown) =>
  typeof s === "string" ? s.replace(/[<>"'`]/g, "").trim().slice(0, 60) : "";

export async function GET() {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const data = await getUserData(user.id);
  return NextResponse.json({ lists: data.lists, titleSnapshots: data.titleSnapshots ?? {} });
}

export async function POST(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const name = cleanListName(body.name);
  if (name.length < 2) return err("Give your list a name (at least 2 characters).");
  const data = await getUserData(user.id);
  if (data.lists.length >= 30) return err("You have reached the 30-list limit.");
  const list: CustomList = {
    id: newId(),
    name,
    titleIds: typeof body.titleId === "string" ? [body.titleId.slice(0, 120)] : [],
    createdAt: new Date().toISOString(),
  };
  const lists = [list, ...data.lists];
  const snapshot = sanitizeTitleSnapshot(body.snapshot, list.titleIds[0] ?? "");
  const titleSnapshots = mergeTitleSnapshots(data.titleSnapshots, snapshot);
  await saveUserData(user.id, snapshot ? { lists, titleSnapshots } : { lists });
  return NextResponse.json({ lists, titleSnapshots }, { status: 201 });
}

export async function PUT(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const body = await readJson(req);
  const id = typeof body.id === "string" ? body.id : "";
  const data = await getUserData(user.id);
  let found = false;
  const lists = data.lists.map((l) => {
    if (l.id !== id) return l;
    found = true;
    const next = { ...l };
    if (typeof body.name === "string" && cleanListName(body.name).length >= 2) next.name = cleanListName(body.name);
    if (typeof body.toggleTitleId === "string") {
      const tid = body.toggleTitleId.slice(0, 120);
      next.titleIds = next.titleIds.includes(tid)
        ? next.titleIds.filter((x) => x !== tid)
        : [tid, ...next.titleIds].slice(0, 500);
    }
    return next;
  });
  if (!found) return err("List not found.", 404);
  const snapId = typeof body.toggleTitleId === "string"
    ? body.toggleTitleId.slice(0, 120)
    : typeof body.titleId === "string" ? body.titleId.slice(0, 120) : "";
  const snapshot = sanitizeTitleSnapshot(body.snapshot, snapId);
  const titleSnapshots = mergeTitleSnapshots(data.titleSnapshots, snapshot);
  await saveUserData(user.id, snapshot ? { lists, titleSnapshots } : { lists });
  return NextResponse.json({ lists, titleSnapshots });
}

export async function DELETE(req: Request) {
  const user = await requireUser();
  if (isResponse(user)) return user;
  const id = new URL(req.url).searchParams.get("id");
  const data = await getUserData(user.id);
  const lists = data.lists.filter((l) => l.id !== id);
  await saveUserData(user.id, { lists });
  return NextResponse.json({ lists, titleSnapshots: data.titleSnapshots ?? {} });
}

import { NextResponse } from "next/server";
import { requirePublisherAccess } from "@/lib/social-publisher-auth";

export const runtime = "nodejs";

export async function GET() {
  try {
    const account = await requirePublisherAccess();
    return NextResponse.json({ hasAccess: Boolean(account) });
  } catch {
    return NextResponse.json({ hasAccess: false });
  }
}

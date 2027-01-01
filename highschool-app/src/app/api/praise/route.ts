import { authenticatePraiseRequest, authenticateWithPending } from "@/features/praise/server/httpAuth";
import { praiseHttp, praiseJson } from "@/features/praise/server/http";
import { parseCreate } from "@/features/praise/server/parsers";
import { listWorkspaceIds } from "@/features/praise/server/repository";
import { createPraise, listPraise } from "@/features/praise/server/service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(request: Request) { return praiseHttp(async () => { const { actor, pending } = await authenticateWithPending(request, listWorkspaceIds); return listPraise(actor, pending); }); }
export async function POST(request: Request) { return praiseHttp(async () => { const actor = await authenticatePraiseRequest(request); return createPraise(actor, parseCreate(await praiseJson(request))); }); }

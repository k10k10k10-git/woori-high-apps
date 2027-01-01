// Vercel이 빌드 직전에 실행한다(vercel.json ignoreCommand). 종료 코드 0 = 이번 빌드를 건너뜀, 1 = 빌드함.
// 사이트는 그대로 두고 배포만 멈추는 한도가 Vercel에 없어서 여기서 막는다(한도 자동 멈춤은 사이트까지 닫는다).
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const TEAM = "team_0JSISIZguFCwif76VRv1Ci8v";

/** 기본 제공 사용량을 넘긴 추가 사용액이 팀 한도에 닿았는지. 응답 모양이 다르면 오류를 낸다. */
export function isOverBudget(spend, budgets) {
  const spent = spend?.data?.currentSpend;
  const limit = budgets?.data?.find(budget => budget.scope === "team")?.amount;
  if (typeof spent !== "number" || typeof limit !== "number") throw new Error("사용액이나 팀 한도를 읽지 못함");
  return { over: spent >= limit, spent, limit };
}

async function read(path, token) {
  const response = await fetch(`https://api.vercel.com${path}teamId=${TEAM}`, {
    headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`조회 실패 ${response.status}`);
  return response.json();
}

/** true면 빌드를 건너뛴다. 조회하지 못하면 급한 수정이 막히지 않도록 빌드한다. */
export async function shouldSkip({ unchanged, token, get = read, log = console.log }) {
  if (unchanged) { log("highschool-app에 바뀐 것이 없어 건너뜁니다."); return true; }
  if (!token) { log("VERCEL_BUDGET_TOKEN이 없어 한도를 확인하지 않고 빌드합니다."); return false; }
  try {
    const [spend, budgets] = await Promise.all([
      get(`/teams/${TEAM}/spend?include=current&`, token), get("/v2/budgets?limit=100&status=active&", token),
    ]);
    const { over, spent, limit } = isOverBudget(spend, budgets);
    log(`추가 사용액 $${spent} / 한도 $${limit}: ${over ? "빌드를 막습니다. 풀려면 Spend Management에서 한도를 올리세요." : "빌드합니다."}`);
    return over;
  } catch (error) {
    log(`한도를 확인하지 못해 빌드합니다: ${error instanceof Error ? error.message : error}`);
    return false;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const unchanged = spawnSync("git", ["diff", "--quiet", "HEAD^", "HEAD", "--", "."]).status === 0;
  process.exitCode = await shouldSkip({ unchanged, token: process.env.VERCEL_BUDGET_TOKEN }) ? 0 : 1;
}

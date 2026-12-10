import { describe, expect, it, vi } from "vitest";
import { canSendSiteRequest, limitSiteRequestText, normalizeSiteRequestsRoot, SITE_REQUEST_MAX, siteRequestAttachmentUrl, unnotifiedResolvedRequests } from "./siteRequest";

describe("사이트 요청함 모델", () => {
  // 2026-12-10: 운영 rtdb 규칙(우리틴즈 0166)이 긴 글을 거절하게 됐다. 입력·저장 상한이 규칙보다 크면 전송이 PERMISSION_DENIED 로 실패한다.
  it("저장 전 글자 칸을 상한까지 자르고, 상한은 운영 rtdb 규칙 상한을 넘지 않는다", () => {
    const ruleMax = { title: 1000, description: 5000, page: 1000, reproduction: 5000, expected: 5000, reporterName: 200, roleLabel: 1000 };
    for (const key of Object.keys(SITE_REQUEST_MAX) as (keyof typeof SITE_REQUEST_MAX)[]) {
      expect(SITE_REQUEST_MAX[key]).toBeLessThanOrEqual(ruleMax[key]);
    }
    const long = (n: number) => "가".repeat(n);
    const limited = limitSiteRequestText({
      title: long(2000), description: long(6000), page: long(1500), reproduction: long(5001), expected: long(5001),
      reporterName: long(300), roleLabel: long(1500), kind: "오류 제보", anonymous: false,
    });
    expect(limited.title).toHaveLength(SITE_REQUEST_MAX.title);
    expect(limited.description).toHaveLength(5000);
    expect(limited.page).toHaveLength(SITE_REQUEST_MAX.page);
    expect(limited.reproduction).toHaveLength(5000);
    expect(limited.expected).toHaveLength(5000);
    expect(limited.reporterName).toHaveLength(SITE_REQUEST_MAX.reporterName);
    expect(limited.roleLabel).toHaveLength(SITE_REQUEST_MAX.roleLabel);
    expect(limited.kind).toBe("오류 제보");
    expect(limitSiteRequestText({ title: "짧은 제목", description: "내용", page: "", reproduction: "", expected: "", reporterName: "가상 교사", roleLabel: "교사" }).title).toBe("짧은 제목");
  });

  it("짧더라도 제목과 본문이 있으면 전송할 수 있다", () => {
    expect(canSendSiteRequest({ title: "오류", description: "멈춤" })).toBe(true);
    expect(canSendSiteRequest({ title: " ", description: "내용" })).toBe(false);
    expect(canSendSiteRequest({ title: "제목", description: "\n" })).toBe(false);
  });

  it("접근 승인 필드와 잘못된 레코드를 무시하고 사용자별 요청만 최신순으로 추출한다", () => {
    const requests = normalizeSiteRequestsRoot({
      userA: {
        email: "member@example.com",
        requestedAt: 100,
        siteRequests: {
          older: { title: "오래된 요청", description: "설명", createdAt: 200, status: "received" },
          broken: { title: "설명 없음", createdAt: 300 },
        },
      },
      userB: {
        siteRequests: {
          newer: { title: "새 요청", description: "설명", createdAt: 400, status: "resolved", resolvedAt: 500 },
        },
      },
    });

    expect(requests.map((request) => [request.ownerUid, request.id, request.status])).toEqual([
      ["userB", "newer", "resolved"],
      ["userA", "older", "received"],
    ]);
  });

  it("해결됐지만 아직 알림을 확인하지 않은 요청만 고른다", () => {
    const requests = normalizeSiteRequestsRoot({
      me: {
        siteRequests: {
          pending: { title: "대기", description: "설명", createdAt: 100 },
          unread: { title: "해결", description: "설명", createdAt: 200, status: "resolved", resolvedAt: 300 },
          read: { title: "확인", description: "설명", createdAt: 400, status: "resolved", resolvedAt: 500, notifiedAt: 600 },
        },
      },
    });

    expect(unnotifiedResolvedRequests(requests).map((request) => request.id)).toEqual(["unread"]);
  });

  it("새 첨부는 Storage 메타데이터만 읽고 레거시 data URL도 계속 표시한다", () => {
    const requests = normalizeSiteRequestsRoot({
      userA: {
        siteRequests: {
          stored: {
            title: "새 첨부",
            description: "설명",
            createdAt: 200,
            attachment: {
              name: "new.jpg",
              type: "image/jpeg",
              size: 100,
              filePath: "site-requests/userA/stored/attachment.jpg",
              fileUrl: "https://firebasestorage.googleapis.com/v0/b/woori-high/o/new.jpg",
            },
          },
          legacy: {
            title: "옛 첨부",
            description: "설명",
            createdAt: 100,
            attachment: {
              name: "old.jpg",
              type: "image/jpeg",
              size: 80,
              dataUrl: "data:image/jpeg;base64,AAAA",
            },
          },
        },
      },
    });

    expect(requests[0].attachment).not.toHaveProperty("dataUrl");
    expect(siteRequestAttachmentUrl(requests[0].attachment!)).toContain("firebasestorage.googleapis.com");
    expect(siteRequestAttachmentUrl(requests[1].attachment!)).toBe("data:image/jpeg;base64,AAAA");
  });

  it("요청 소유자 경로가 아닌 외부 첨부 주소는 무시한다", () => {
    const [request] = normalizeSiteRequestsRoot({
      userA: {
        siteRequests: {
          requestA: {
            title: "잘못된 첨부",
            description: "설명",
            createdAt: 100,
            attachment: {
              name: "bad.jpg",
              type: "image/jpeg",
              size: 10,
              filePath: "site-requests/other/requestA/attachment.jpg",
              fileUrl: "https://example.com/bad.jpg",
            },
          },
        },
      },
    });

    expect(request.attachment).toBeUndefined();
  });

  it("Supabase 저장소로 옮긴 뒤의 첨부는 같은 파일의 서명 주소일 때만 보여 준다", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abcdefghijklmnopqrst.supabase.co");
    const signed = (path: string) => `https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/sign/highschool/${path}?token=t`;
    const attachment = (fileUrl: string) => ({ name: "a.jpg", type: "image/jpeg", size: 10, filePath: "site-requests/userA/requestA/attachment.jpg", fileUrl });
    const read = (fileUrl: string) => normalizeSiteRequestsRoot({ userA: { siteRequests: { requestA: { title: "첨부", description: "설명", createdAt: 1, attachment: attachment(fileUrl) } } } })[0].attachment;
    expect(read(signed("site-requests/userA/requestA/attachment.jpg"))?.fileUrl).toContain("/sign/highschool/");
    expect(read(signed("site-requests/other/requestA/attachment.jpg"))).toBeUndefined();
    vi.unstubAllEnvs();
  });
});
